// vite.electron.config.js
import { spawn } from 'child_process';
import { builtinModules } from 'module';
import { fileURLToPath } from 'url';
import electronPath from 'electron';
import { defineConfig } from 'vite';

function electronRestartPlugin() {
  // Exceeds killCEAProcess()'s 10s fallback deadline so backend cleanup can finish.
  const STOP_TIMEOUT_MS = 12000;

  let isWatch = false;
  let electronProcess = null;
  let stopPromise = null;
  let restartScheduled = false;
  let shuttingDown = false;
  let listenersRegistered = false;
  let lifecycleChain = Promise.resolve();

  const isRunning = (proc) =>
    proc && proc.exitCode === null && proc.signalCode === null;

  const requestQuit = (proc) => {
    if (!isRunning(proc)) return;

    if (proc.connected) {
      try {
        proc.send('electron-dev-quit', (err) => {
          if (err && isRunning(proc)) {
            proc.kill('SIGTERM');
          }
        });
        return;
      } catch {
        // Fall through to signal fallback if IPC channel is unavailable
      }
    }

    proc.kill('SIGTERM');
  };

  const stopElectron = () => {
    if (stopPromise) return stopPromise;

    if (!isRunning(electronProcess)) {
      electronProcess = null;
      return Promise.resolve();
    }

    const proc = electronProcess;
    electronProcess = null;

    stopPromise = new Promise((resolve) => {
      const forceKillTimer = setTimeout(() => {
        if (isRunning(proc)) {
          proc.kill('SIGKILL');
        }
      }, STOP_TIMEOUT_MS);

      proc.once('exit', () => {
        clearTimeout(forceKillTimer);
        stopPromise = null;
        resolve();
      });

      requestQuit(proc);
    });

    return stopPromise;
  };

  const startElectron = () => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;

    const proc = spawn(electronPath, ['.'], {
      stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
      env,
    });
    electronProcess = proc;

    proc.once('exit', (code) => {
      if (electronProcess !== proc) return;
      electronProcess = null;

      // User quit Electron cleanly -> exit watcher so `concurrently -k` stops Vite too.
      // On non-zero crashes, stay watching so fixing the error auto-relaunches Electron.
      if (!shuttingDown && code === 0) {
        process.exit(0);
      }
    });
  };

  const cleanup = () => {
    shuttingDown = true;
    if (isRunning(electronProcess)) {
      requestQuit(electronProcess);
    }
  };

  const handleSignal = () => {
    shuttingDown = true;
    stopElectron().finally(() => process.exit(0));
  };

  const registerCleanup = () => {
    if (listenersRegistered) return;
    listenersRegistered = true;
    process.once('SIGINT', handleSignal);
    process.once('SIGTERM', handleSignal);
    process.once('exit', cleanup);
  };

  return {
    name: 'electron-restart',
    config(config) {
      if (config.build?.watch) {
        isWatch = true;
        return {
          build: {
            minify: false,
            sourcemap: true,
          },
        };
      }
    },
    writeBundle() {
      if (!isWatch || shuttingDown) return;
      registerCleanup();

      if (restartScheduled) return;
      restartScheduled = true;

      lifecycleChain = lifecycleChain.then(async () => {
        if (shuttingDown) return;
        restartScheduled = false;
        await stopElectron();
        if (shuttingDown || restartScheduled) return;
        startElectron();
      });
    },
    closeWatcher() {
      shuttingDown = true;
      return stopElectron();
    },
  };
}

export default defineConfig({
  publicDir: false,
  plugins: [electronRestartPlugin()],
  build: {
    outDir: 'dist-electron',
    lib: {
      entry: {
        main: fileURLToPath(new URL('electron/main.js', import.meta.url)),
        preload: fileURLToPath(
          new URL('electron/preload.cjs', import.meta.url),
        ),
      },
      formats: ['cjs'],
    },
    rollupOptions: {
      external: [
        'electron',
        ...builtinModules,
        ...builtinModules.map((m) => `node:${m}`),
      ],
      output: {
        entryFileNames: '[name].cjs',
        format: 'cjs',
      },
    },
  },
});
