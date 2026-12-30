import { spawn } from 'child_process';
import { app, dialog, Menu } from 'electron';
import { readdir, lstat } from 'fs/promises';
import path from 'path';

import { getActivatedEnv, getCEAenv, removeCEAenv } from './cea/env.js';
import { getRootPath } from './cea/paths.js';
import { killCEAProcess } from './cea/process.js';

const REMOVE_ENV_ID = 'remove-cea-env';

const getFolderSize = async (dir) => {
  let size = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) size += await getFolderSize(entryPath);
    else size += (await lstat(entryPath)).size;
  }
  return size;
};

// Windows only: replaces the CEA Console shortcuts the CityEnergyAnalyst installer used to create
const openConsole = async () => {
  try {
    if (!(await getCEAenv())) {
      throw new Error('The CEA environment has not been set up yet.');
    }
    // `start` gives PowerShell a window of its own, which outlives the app
    spawn(
      process.env.ComSpec ?? 'C:\\Windows\\System32\\cmd.exe',
      [
        '/d',
        '/c',
        'start "CEA Console" powershell.exe -NoLogo -NoExit -ExecutionPolicy Bypass -Command "$Host.UI.RawUI.WindowTitle = \'CEA Console\'"',
      ],
      {
        env: await getActivatedEnv(),
        cwd: app.getPath('home'),
        windowsHide: true,
        windowsVerbatimArguments: true,
      },
    ).on('error', (error) => console.error(error));
  } catch (error) {
    console.error(error);
    await dialog.showMessageBox({
      type: 'error',
      message: 'Could not open the CEA Console',
      detail: error.message,
    });
  }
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
    detail: `This deletes ${root} and closes CEA. Any running simulations will stop and unsaved changes will be lost. Your projects will not be touched.\n\nTo uninstall, delete the app afterwards. Opening it again sets the environment up from scratch, which needs an internet connection.`,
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
  // Not quit(), which a page with unsaved changes can cancel: the backend is already gone
  app.exit();
};

export const enableRemoveEnv = () => {
  const item = Menu.getApplicationMenu()?.getMenuItemById(REMOVE_ENV_ID);
  if (item) item.enabled = true;
};

export const setAppMenu = () => {
  const removeEnvItem = {
    id: REMOVE_ENV_ID,
    // Until startup has finished, setup could still be writing to the environment
    enabled: false,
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
            submenu: [
              { label: 'Open CEA Console', click: openConsole },
              { type: 'separator' },
              removeEnvItem,
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ]),
  );
};
