// Runs the real built main process with test folders and automatic dialog answers. See run.mjs.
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

const start = Date.now();
app.on('browser-window-created', (_, window) => {
  const contents = window.webContents;
  const send = contents.send.bind(contents);
  contents.send = (channel, message) => {
    const seconds = ((Date.now() - start) / 1000).toFixed(1);
    if (!/elapsed|%/.test(message)) log(`+${seconds}s`, message);
    return send(channel, message);
  };
  contents.on('did-finish-load', () => {
    if (contents.getURL().includes('splash')) return;
    log(`+${((Date.now() - start) / 1000).toFixed(1)}s MAIN WINDOW`);
    if (mode === 'remove') {
      Menu.getApplicationMenu()
        .items.flatMap((item) => item.submenu?.items ?? [])
        .find((item) => item.label.startsWith('Remove CEA'))
        .click();
    } else setTimeout(() => app.quit(), 1000);
  });
});

require('./dist-electron/main.cjs');
