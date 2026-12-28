import { existsSync } from 'fs';
import { mkdir, readFile, readdir, rm, statfs, writeFile } from 'fs/promises';
import path from 'path';

import { downloadFile } from '../download.js';
import { CEAError } from './errors.js';
import {
  getManifestPath,
  getPrefixPath,
  getPythonPath,
  getRootPath,
} from './paths.js';
import { ensurePixi, run, runPixi } from './pixi.js';

const RELEASES_URL =
  'https://github.com/architecture-building-systems/CityEnergyAnalyst/releases/download';

// Downloaded packages and the environment built from them exist side by side during setup
export const REQUIRED_DISK_SPACE = 6 * 1024 ** 3;

// Written last, so an environment without it was never finished and has to be rebuilt
const getMarkerPath = () => path.join(getRootPath(), 'ready.json');

export const getFreeDiskSpace = async () => {
  await mkdir(getRootPath(), { recursive: true });
  const { bavail, bsize } = await statfs(getRootPath());
  return bavail * bsize;
};

/** True if CEA was installed with `pip install -e` in this environment, i.e. by a developer. */
export const hasEditableCEA = async (prefix) => {
  const sitePackages = [path.join(prefix, 'Lib', 'site-packages')];
  try {
    const libs = await readdir(path.join(prefix, 'lib'));
    for (const lib of libs.filter((name) => name.startsWith('python3.'))) {
      sitePackages.push(path.join(prefix, 'lib', lib, 'site-packages'));
    }
  } catch {
    // Windows environments have no lib/python3.x
  }

  for (const dir of sitePackages) {
    try {
      const files = await readdir(dir);
      // Written instead of dist-info by older versions of pip and CEA
      if (files.some((name) => /^cityenergyanalyst\.egg-link$/i.test(name))) {
        return true;
      }
      const distInfo = files.find((name) =>
        /^cityenergyanalyst-.*\.dist-info$/i.test(name),
      );
      if (!distInfo) continue;
      const directUrl = JSON.parse(
        await readFile(path.join(dir, distInfo, 'direct_url.json'), 'utf-8'),
      );
      if (directUrl.dir_info?.editable) return true;
    } catch {
      // No such folder, or CEA was installed from a wheel or git
    }
  }
  return false;
};

/** @returns {Promise<{ version: string, editable: boolean } | null>} null if there is no usable environment */
export const getCEAenv = async () => {
  try {
    const { version } = JSON.parse(await readFile(getMarkerPath(), 'utf-8'));
    if (!version || !existsSync(getPythonPath())) return null;
    return { version, editable: await hasEditableCEA(getPrefixPath()) };
  } catch {
    return null;
  }
};

/** Parse `sha256sum` output into { filename: checksum }. */
export const parseChecksums = (text) =>
  Object.fromEntries(
    text
      .split(/\r?\n/)
      .map((line) => line.match(/^([0-9a-f]{64}) [ *]([\w.+-]+)$/))
      .filter(Boolean)
      .map(([, checksum, name]) => [name, checksum]),
  );

// Fetch the files describing the environment, all of them or none
const fetchReleaseFiles = async (version) => {
  const releaseUrl = `${RELEASES_URL}/v${version}`;
  const dir = path.join(getRootPath(), 'release');
  await rm(dir, { recursive: true, force: true });

  const checksumsPath = path.join(dir, 'SHA256SUMS');
  await downloadFile(`${releaseUrl}/SHA256SUMS`, checksumsPath);
  const checksums = parseChecksums(await readFile(checksumsPath, 'utf-8'));

  const wheel = Object.keys(checksums).find((name) => name.endsWith('.whl'));
  if (!checksums['pyproject.toml'] || !checksums['pixi.lock'] || !wheel) {
    throw new CEAError(`The CEA ${version} release is missing files.`);
  }

  for (const name of ['pyproject.toml', 'pixi.lock', wheel]) {
    await downloadFile(`${releaseUrl}/${name}`, path.join(dir, name), {
      sha256: checksums[name],
    });
  }
  return { dir, wheelPath: path.join(dir, wheel) };
};

/**
 * Create the environment for a CEA version, or update the existing one to it.
 * @param {string} version CEA version, without the leading "v"
 * @param {(stage: string, message: string) => void} onStage called as each step starts, with a
 *   fixed stage name for telemetry and a message for the user
 */
export const setupCEAenv = async (version, onStage) => {
  onStage('fetch_pixi', 'Downloading setup tools...');
  let lastPercent = -1;
  await ensurePixi((received, total) => {
    const percent = total ? Math.floor((received / total) * 100) : 0;
    if (percent < lastPercent + 5) return;
    lastPercent = percent;
    onStage('fetch_pixi', `Downloading setup tools... ${percent}%`);
  });

  onStage('fetch_lock', `Downloading CEA ${version}...`);
  const { dir, wheelPath } = await fetchReleaseFiles(version);

  // From here on the existing environment is being changed
  await rm(getMarkerPath(), { force: true });
  for (const name of ['pyproject.toml', 'pixi.lock']) {
    await writeFile(
      path.join(path.dirname(getManifestPath()), name),
      await readFile(path.join(dir, name)),
    );
  }

  const started = Date.now();
  const installMessage =
    'Downloading and installing packages...\n(this might take a few minutes)';
  onStage('pixi_install', installMessage);
  // pixi prints no progress without a terminal, so show that time is passing
  const ticker = setInterval(() => {
    const seconds = Math.round((Date.now() - started) / 1000);
    onStage('pixi_install', `${installMessage}\n${seconds}s elapsed`);
  }, 5000);
  try {
    await runPixi('install');
  } finally {
    clearInterval(ticker);
  }

  onStage('install_cea', `Installing CEA ${version}...`);
  // The lock already holds every dependency, so take nothing from PyPI
  await run(getPythonPath(), [
    '-m',
    'pip',
    'install',
    '--no-index',
    '--no-deps',
    '--force-reinstall',
    wheelPath,
  ]);

  onStage(
    'verify',
    'Checking CEA environment...\n(this can take a minute the first time)',
  );
  await verifyCEAenv(version);

  await writeFile(getMarkerPath(), JSON.stringify({ version }));
  for (const name of ['cache', 'release']) {
    await rm(path.join(getRootPath(), name), { recursive: true, force: true });
  }
};

// Load the whole backend without starting the server. This finds broken packages while the user can
// still retry, and gets macOS's slow first scan of the native libraries done during setup.
const verifyCEAenv = async (version) => {
  const env = await getActivatedEnv();
  const output = await run(
    getPythonPath(),
    ['-c', 'import cea, cea.interfaces.dashboard.app; print(cea.__version__)'],
    { env },
  );
  // Imports may print too, so only the last line is the version
  const installed = output.trim().split(/\r?\n/).at(-1);
  if (installed !== version) {
    throw new CEAError(`Expected CEA ${version} but found ${installed}.`);
  }
};

/** Variables an activated environment has (PATH, GDAL_DATA, PROJ_LIB...), on top of our own. */
export const getActivatedEnv = async () => {
  const hook = JSON.parse(await runPixi('shell-hook', ['--json']));
  const env = { ...process.env, PYTHONNOUSERSITE: '1' };
  // Windows names are case-insensitive, but a copied environment is a plain object: without this,
  // "Path" and "PATH" could both be passed on
  if (process.platform === 'win32') {
    const activated = new Set(
      Object.keys(hook.environment_variables).map((key) => key.toUpperCase()),
    );
    for (const key of Object.keys(env)) {
      if (activated.has(key.toUpperCase())) delete env[key];
    }
  }
  return { ...env, ...hook.environment_variables };
};

export const removeCEAenv = () =>
  rm(getRootPath(), { recursive: true, force: true, maxRetries: 5 });
