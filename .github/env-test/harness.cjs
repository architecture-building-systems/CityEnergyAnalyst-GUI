// Runs the real built main process with test folders and automatic dialog answers. See run.mjs.
const childProcess = require('child_process');
const electron = require('electron');
const fs = require('fs');
const path = require('path');

const { app, dialog, Menu } = electron;
const { E2E_BASE: base, E2E_MODE: mode } = process.env;
const log = (...parts) =>
  fs.appendFileSync(path.join(base, 'e2e.log'), `${parts.join(' ')}\n`);

for (const name of ['userData', 'documents', 'logs']) {
  fs.mkdirSync(path.join(base, name), { recursive: true });
  app.setPath(name, path.join(base, name));
}
Object.defineProperty(app, 'isPackaged', { value: true });

dialog.showMessageBox = async (...args) => {
  const options = args.at(-1);
  const wanted = options.buttons?.indexOf('Remove and quit') ?? -1;
  const response = wanted >= 0 ? wanted : (options.cancelId ?? 0);
  log('DIALOG', options.message, options.detail ?? '');
  return { response, checkboxChecked: false };
};
dialog.showMessageBoxSync = (...args) => {
  log('ERROR DIALOG', args.at(-1).message, args.at(-1).detail);
  return 1;
};

const findMenu = (label) =>
  Menu.getApplicationMenu()
    .items.flatMap((item) => item.submenu?.items ?? [])
    .find((item) => item.label.startsWith(label));
const clickMenu = (label) => {
  const item = findMenu(label);
  if (!item.enabled) throw new Error(`"${label}" is disabled`);
  item.click();
};

// Open the console for real, then check that its window started and that `cea` works in it
const { spawn } = childProcess;
childProcess.spawn = (command, args, options) => {
  const child = spawn(command, args, options);
  if (String(args).includes('CEA Console')) {
    setTimeout(() => {
      const powershell = (script) =>
        childProcess
          .spawnSync('powershell.exe', ['-NoProfile', '-Command', script], {
            env: options.env,
            encoding: 'utf-8',
          })
          .stdout.trim();
      const isConsole =
        "Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*-NoExit*CEA Console*' }";
      log('CONSOLE WINDOWS', powershell(`@(${isConsole}).Count`));
      log('CONSOLE CEA', powershell('(Get-Command cea).Source; cea --version'));
      powershell(`${isConsole} | ForEach-Object { Stop-Process $_.ProcessId }`);
      app.quit();
    }, 5000);
  }
  return child;
};

const start = Date.now();
app.on('browser-window-created', (_, window) => {
  const contents = window.webContents;
  const send = contents.send.bind(contents);
  contents.send = (channel, message) => {
    const seconds = ((Date.now() - start) / 1000).toFixed(1);
    if (!/elapsed|%/.test(message)) log(`+${seconds}s`, message);
    if (/packages/.test(message) && findMenu('Remove CEA').enabled) {
      log('ERROR: the environment can be removed during setup');
    }
    return send(channel, message);
  };
  contents.on('did-finish-load', () => {
    if (contents.getURL().includes('splash')) return;
    log(`+${((Date.now() - start) / 1000).toFixed(1)}s MAIN WINDOW`);
    if (mode === 'remove') clickMenu('Remove CEA');
    else if (mode === 'restart' && process.platform === 'win32') {
      clickMenu('Open CEA Console');
    } else setTimeout(() => app.quit(), 1000);
  });
});

require('./dist-electron/main.cjs');
