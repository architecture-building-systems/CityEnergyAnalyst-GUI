import { app } from 'electron';
import { existsSync } from 'fs';
import { readdir, rm } from 'fs/promises';
import path from 'path';

import { hasEditableCEA } from './env.js';

// Up to 4.0.0-beta.9 the environment was made with micromamba. The macOS app kept it in Documents.
// On Windows the CityEnergyAnalyst installer put it next to the app, which it installed in an "app"
// subfolder. App updates stay in that subfolder, so they find it there.
const getLegacyPaths = () => {
  if (process.platform === 'darwin') {
    const root = path.join(app.getPath('documents'), 'CityEnergyAnalyst');
    return { root, prefix: path.join(root, 'envs', 'cea') };
  }
  if (process.platform === 'win32') {
    const root = path.resolve(path.dirname(process.execPath), '..');
    return {
      root,
      prefix: path.join(root, 'dependencies', 'micromamba', 'envs', 'cea'),
    };
  }
  return null;
};

/** @returns {Promise<{ root: string, removable: boolean } | null>} */
export const findLegacyEnv = async () => {
  const legacy = getLegacyPaths();
  if (!legacy || !existsSync(path.join(legacy.prefix, 'conda-meta'))) {
    return null;
  }
  return {
    root: legacy.root,
    removable: !(await hasEditableCEA(legacy.prefix)),
  };
};

// The old uninstaller would remove the app but not know about the new environment, and the console
// shortcuts open the old one
const getWindowsLeftovers = async (root) => {
  const startMenu = 'Microsoft/Windows/Start Menu/Programs/City Energy Analyst';
  const uninstallers = (await readdir(root)).filter((name) =>
    /^Uninstall_CityEnergyAnalyst_.*\.exe$/.test(name),
  );
  return [
    ...['micromamba', 'micromamba.exe', 'cea-env.ps1', 'cea-env.bat'].map(
      (name) => path.join(root, 'dependencies', name),
    ),
    ...uninstallers.map((name) => path.join(root, name)),
    path.join(root, 'CEA Console.lnk'),
    path.join(app.getPath('desktop'), 'CEA Console.lnk'),
    path.join(app.getPath('appData'), startMenu, 'CEA Console.lnk'),
    path.join(
      app.getPath('appData'),
      startMenu,
      'Uninstall CityEnergy Analyst.lnk',
    ),
  ];
};

/** Remove only what CEA created: users may keep projects or other environments in here. */
export const removeLegacyEnv = async () => {
  const { root } = getLegacyPaths();
  const items =
    process.platform === 'win32'
      ? await getWindowsLeftovers(root)
      : ['envs/cea', 'pkgs', 'conda-lock.yml'].map((item) =>
          path.join(root, item),
        );
  for (const item of items) {
    await rm(item, { recursive: true, force: true, maxRetries: 3 });
  }
};
