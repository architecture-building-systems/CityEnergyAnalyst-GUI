import { app, dialog } from 'electron';

import { openLog } from '../log.js';
import {
  getCEAenv,
  getFreeDiskSpace,
  removeCEAenv,
  REQUIRED_DISK_SPACE,
  setupCEAenv,
} from './env.js';
import { CEAError } from './errors.js';
import { findLegacyEnv, removeLegacyEnv } from './legacy.js';

const DOCS_URL =
  'https://city-energy-analyst.readthedocs.io/en/latest/installation/desktop-environment.html';

const formatGB = (bytes) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

/** @returns {Promise<'remove' | 'keep' | 'quit'>} what to do with the old environment */
const askAboutLegacyEnv = async (window, { root, removable }) => {
  const actions = removable ? ['remove', 'keep', 'quit'] : ['keep', 'quit'];
  const labels = {
    remove: 'Set up and remove old',
    keep: removable ? 'Set up and keep old' : 'Set up',
    quit: 'Quit',
  };
  const { response } = await dialog.showMessageBox(window, {
    type: 'info',
    title: 'CEA environment has moved',
    message: 'This version of CEA needs to set up a new environment',
    detail: [
      'CEA now keeps its Python environment in its own folder, and installs the same package versions for everyone.',
      removable
        ? `The old environment in ${root} is no longer used and can be removed once the new one works.`
        : `The old environment in ${root} has a development install of CEA, so it will be left as it is.`,
      'Your projects will not be touched.',
      `More information: ${DOCS_URL}`,
    ].join('\n\n'),
    buttons: actions.map((action) => labels[action]),
    defaultId: 0,
    cancelId: actions.indexOf('quit'),
  });
  return actions[response];
};

/** Make sure there is room to set up. Returns true if the old environment was removed for it. */
const ensureDiskSpace = async (window, legacy) => {
  let free = await getFreeDiskSpace();
  if (free >= REQUIRED_DISK_SPACE) return false;

  // An interrupted setup may be what is using the space. It is only worth keeping if there is room
  // to finish it.
  await removeCEAenv();
  free = await getFreeDiskSpace();
  if (free >= REQUIRED_DISK_SPACE) return false;

  const shortage = `Setting up CEA needs about ${formatGB(REQUIRED_DISK_SPACE)} of free disk space, but only ${formatGB(free)} is available.`;
  if (!legacy?.removable) {
    throw new CEAError(`${shortage} Free up some space and try again.`);
  }

  const { response } = await dialog.showMessageBox(window, {
    type: 'warning',
    title: 'Not enough disk space',
    message: 'Remove the old CEA environment first?',
    detail: `${shortage}\n\nRemoving the old environment now makes room, but CEA will not run until the new one is set up.`,
    buttons: ['Remove old and continue', 'Quit'],
    defaultId: 1,
    cancelId: 1,
  });
  if (response !== 0) {
    throw new CEAError(shortage);
  }
  await removeLegacyEnv();
  if ((await getFreeDiskSpace()) < REQUIRED_DISK_SPACE) {
    throw new CEAError(`${shortage} Free up some space and try again.`);
  }
  return true;
};

/** @returns {Promise<boolean>} whether to try again */
const askToRetry = async (window, error) => {
  for (;;) {
    const { response } = await dialog.showMessageBox(window, {
      type: 'error',
      title: 'CEA Error',
      message: 'Could not set up the CEA environment',
      detail: `${error.message}\n\nCheck your internet connection and try again.`,
      buttons: ['Retry', 'Show logs', 'Exit'],
      defaultId: 0,
      cancelId: 2,
    });
    if (response !== 1) return response === 0;
    openLog();
  }
};

const setupWithRetry = async (window, version, onStage) => {
  for (;;) {
    try {
      return await setupCEAenv(version, onStage);
    } catch (error) {
      console.error(error);
      if (!(await askToRetry(window, error))) {
        error.userNotified = true;
        throw error;
      }
    }
  }
};

/**
 * Create or update the CEA environment if needed.
 * @param {(stage: string, message: string) => void} onStage see setupCEAenv
 * @returns {Promise<boolean>} false if the user chose to quit
 */
export const prepareCEAenv = async ({ window, online, onStage }) => {
  const version = app.getVersion();

  onStage('env_check', 'Checking for CEA environment...');
  const env = await getCEAenv();
  console.debug({ appVersion: version, env });

  if (env) {
    // A development install is the user's own to update, and an older environment still works
    if (env.editable || env.version === version || !online) return true;
    onStage(
      'env_check',
      `Updating CEA environment (${env.version} -> ${version})...`,
    );
    await setupWithRetry(window, version, onStage);
    return true;
  }

  if (!online) {
    throw new CEAError(
      'Setting up CEA for the first time needs an internet connection.',
    );
  }

  const legacy = await findLegacyEnv();
  const action = legacy ? await askAboutLegacyEnv(window, legacy) : 'keep';
  if (action === 'quit') return false;

  const alreadyRemoved = await ensureDiskSpace(window, legacy);
  await setupWithRetry(window, version, onStage);

  if (action === 'remove' && !alreadyRemoved) {
    onStage('remove_legacy', 'Removing old CEA environment...');
    try {
      await removeLegacyEnv();
    } catch (error) {
      // The new environment works, so leftovers should not stop CEA from starting. Expected if CEA
      // was installed for all users on Windows, where removing it needs an administrator.
      console.error('Could not remove old CEA environment:', error);
      await dialog.showMessageBox(window, {
        type: 'warning',
        title: 'Old CEA environment',
        message: 'Could not remove all of the old CEA environment',
        detail: `CEA is ready to use. To free up the space, see "Removing the old environment by hand" at ${DOCS_URL}\n\nThe old environment is in ${legacy.root}`,
        buttons: ['Continue'],
      });
    }
  }
  return true;
};
