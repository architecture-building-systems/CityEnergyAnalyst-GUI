// vite.electron.config.js
import { spawn } from 'child_process';
import { builtinModules } from 'module';
import { fileURLToPath } from 'url';
import electronPath from 'electron';
import { defineConfig } from 'vite';

function electronRestartPlugin() {
  let isWatch = false;
  let electronProcess = null;
  let restartScheduled = false;
  let shuttingDown = false;
  let listenersRegistered = false;
  let lifecycleChain = Promise.resolve();

  const stopElectron = () =>
    new Promise((resolve) => {
      if (!electronProcess || electronProcess.exitCode !== null) {
        electronProcess = null;
        resolve();
        return;
      }

      const proc = electronProcess;
      electronProcess = null;

      const forceKillTimer = setTimeout(() => {
        if (proc.exitCode === null) {
          proc.kill('SIGKILL');
        }
      }, 5000);

      proc.once('exit', () => {
        clearTimeout(forceKillTimer);
        resolve();
      });

      proc.kill('SIGTERM');
    });

  const startElectron = () => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;

    const proc = spawn(electronPath, ['.'], {
      stdio: 'inherit',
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
    if (electronProcess && electronProcess.exitCode === null) {
      electronProcess.kill('SIGTERM');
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
      cleanup();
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
