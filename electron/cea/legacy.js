import { app } from 'electron';
import { existsSync } from 'fs';
import { rm } from 'fs/promises';
import path from 'path';

import { hasEditableCEA } from './env.js';

// Up to 4.0.0-beta.9 the macOS app kept a micromamba environment in Documents. On Windows the old
// environment belongs to the CityEnergyAnalyst installer, which removes it itself.
const getLegacyRoot = () =>
  path.join(app.getPath('documents'), 'CityEnergyAnalyst');

/** @returns {Promise<{ root: string, removable: boolean } | null>} */
export const findLegacyEnv = async () => {
  if (process.platform !== 'darwin') return null;
  const root = getLegacyRoot();
  const prefix = path.join(root, 'envs', 'cea');
  if (!existsSync(path.join(prefix, 'conda-meta'))) return null;
  return { root, removable: !(await hasEditableCEA(prefix)) };
};

/** Remove only what the app created: users may keep projects or other environments in here. */
export const removeLegacyEnv = async () => {
  const root = getLegacyRoot();
  for (const item of [path.join('envs', 'cea'), 'pkgs', 'conda-lock.yml']) {
    await rm(path.join(root, item), { recursive: true, force: true });
  }
};
