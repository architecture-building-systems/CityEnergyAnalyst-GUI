// Temporary: checks that the app can build, start, restart and remove its CEA environment.
// Usage: node run.mjs <folder with release files> <empty work folder> <CEA version>
import { spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import net from 'net';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const [releaseDir, base, version] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
const electronPath = createRequire(import.meta.url)('electron');
const PORT = 5963;
const RELEASES =
  'https://github.com/architecture-building-systems/CityEnergyAnalyst/releases/download';

const server = http.createServer((req, res) => {
  const file = path.join(releaseDir, path.basename(req.url));
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  return fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

// The app under test: the built main process, pointed at the local release and a spare port
const appDir = path.join(base, 'app');
fs.mkdirSync(path.join(appDir, 'dist'), { recursive: true });
fs.cpSync(
  path.join(here, '../../dist-electron'),
  path.join(appDir, 'dist-electron'),
  { recursive: true },
);
fs.copyFileSync(
  path.join(here, 'harness.cjs'),
  path.join(appDir, 'harness.cjs'),
);
fs.writeFileSync(path.join(appDir, 'dist/index.html'), 'ok');
fs.writeFileSync(
  path.join(appDir, 'package.json'),
  JSON.stringify({ name: 'cea-env-test', version, main: 'harness.cjs' }),
);
const mainPath = path.join(appDir, 'dist-electron/main.cjs');
const main = fs.readFileSync(mainPath, 'utf-8');
if (!main.includes(RELEASES) || !/\b5050\b/.test(main))
  throw new Error('Could not patch main.cjs');
fs.writeFileSync(
  mainPath,
  main
    .replaceAll(RELEASES, `http://127.0.0.1:${server.address().port}`)
    .replace(/\b5050\b/g, String(PORT)),
);

const home = path.join(base, 'home');
fs.mkdirSync(home, { recursive: true });
const localAppData = path.join(base, 'Lokäl Data');
fs.mkdirSync(localAppData, { recursive: true });
const root =
  process.platform === 'win32'
    ? path.join(localAppData, 'cea-env')
    : path.join(base, 'userData', 'cea-env');

const portInUse = () =>
  new Promise((resolve) => {
    const socket = net.connect(PORT, '127.0.0.1');
    socket.on('connect', () => resolve(socket.destroy() && true));
    socket.on('error', () => resolve(false));
  });

const runApp = async (mode, timeout) => {
  const logPath = path.join(base, 'e2e.log');
  fs.writeFileSync(logPath, '');
  const child = spawn(electronPath, [appDir], {
    env: {
      ...process.env,
      E2E_BASE: base,
      E2E_MODE: mode,
      HOME: home,
      USERPROFILE: home,
      LOCALAPPDATA: localAppData,
      CEA_PORT: String(PORT),
      CEA_HOST: '127.0.0.1',
    },
    stdio: [
      'ignore',
      fs.openSync(path.join(base, `${mode}.out.log`), 'w'),
      'inherit',
    ],
  });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill();
  }, timeout);
  const exit = await new Promise((resolve) => {
    child.on('exit', (code, signal) => resolve(signal ?? code));
  });
  clearTimeout(timer);

  const log = fs.readFileSync(logPath, 'utf-8');
  console.log(`--- ${mode}\n${log}`);
  if (!log.includes('MAIN WINDOW')) {
    console.log(
      fs.readFileSync(path.join(base, `${mode}.out.log`), 'utf-8').slice(-6000),
    );
    throw new Error(`${mode}: the app did not reach its main window`);
  }
  if (log.includes('ERROR: ')) throw new Error(`${mode}: see the log above`);
  if (timedOut) throw new Error(`${mode}: the app did not exit in time`);
  if (exit !== 0) throw new Error(`${mode}: the app exited with ${exit}`);
  if (mode === 'restart' && process.platform === 'win32') {
    const works =
      /CONSOLE WINDOWS 1\b/.test(log) &&
      /CONSOLE CEA .*cea-env.*\r?\n.*version/i.test(log);
    if (!works) throw new Error('restart: the CEA Console did not work');
  }
  if (await portInUse())
    throw new Error(`${mode}: the backend is still running`);
};

const check = (condition, message) => {
  if (!condition) throw new Error(message);
};
try {
  await runApp('setup', 12 * 60_000);
  check(
    fs.existsSync(path.join(root, 'ready.json')),
    'setup: not marked ready',
  );
  await runApp('restart', 3 * 60_000);
  // Like a page with unsaved changes, which must not keep the app open without its backend
  fs.writeFileSync(
    path.join(appDir, 'dist/index.html'),
    '<script>window.onbeforeunload = () => false;</script>ok',
  );
  await runApp('remove', 5 * 60_000);
  check(!fs.existsSync(root), 'remove: environment still there');
  console.log('PASSED');
} finally {
  server.close();
}
