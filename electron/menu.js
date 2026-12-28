import { app, dialog, Menu } from 'electron';
import { readdir, lstat } from 'fs/promises';
import path from 'path';

import { removeCEAenv } from './cea/env.js';
import { getRootPath } from './cea/paths.js';
import { killCEAProcess } from './cea/process.js';

const getFolderSize = async (dir) => {
  let size = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) size += await getFolderSize(entryPath);
    else size += (await lstat(entryPath)).size;
  }
  return size;
};

const confirmRemoveEnv = async () => {
  const root = getRootPath();
  let size;
  try {
    size = await getFolderSize(root);
  } catch {
    await dialog.showMessageBox({
      type: 'info',
      message: 'There is no CEA environment to remove.',
    });
    return;
  }

  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Remove CEA environment',
    message: `Remove the CEA environment (${(size / 1024 ** 3).toFixed(1)} GB)?`,
    detail: `This deletes ${root} and closes CEA. Any running simulations will stop. Your projects will not be touched.\n\nTo uninstall, delete the app afterwards. Opening it again sets the environment up from scratch, which needs an internet connection.`,
    buttons: ['Remove and quit', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
  });
  if (response !== 0) return;

  try {
    await killCEAProcess();
    await removeCEAenv();
  } catch (error) {
    console.error(error);
    await dialog.showMessageBox({
      type: 'error',
      message: 'Could not remove the whole CEA environment.',
      detail: `Delete this folder by hand: ${root}\n\n${error.message}`,
    });
  }
  app.quit();
};

export const setAppMenu = () => {
  const removeEnvItem = {
    label: 'Remove CEA environment...',
    click: confirmRemoveEnv,
  };
  const isMac = process.platform === 'darwin';

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      isMac
        ? {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              removeEnvItem,
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          }
        : {
            label: 'File',
            submenu: [removeEnvItem, { type: 'separator' }, { role: 'quit' }],
          },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ]),
  );
};
