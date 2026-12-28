import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { chmod, mkdir, rename, rm } from 'fs/promises';
import path from 'path';

import { downloadFile } from '../download.js';
import { PixiError } from './errors.js';
import { getManifestPath, getPixiPath, getRootPath } from './paths.js';

// Keep in step with the pixi version in CEA's CI and Dockerfile. Checksums are from sha256.sum in
// the pixi release.
export const PIXI_VERSION = '0.85.0';
const PIXI_ASSETS = {
  'darwin-arm64': {
    name: 'pixi-aarch64-apple-darwin.tar.gz',
    sha256: '99f893da09dda63ec038d4476f01c8f735b276781c6862bdd4415b9e944f4675',
  },
  'darwin-x64': {
    name: 'pixi-x86_64-apple-darwin.tar.gz',
    sha256: 'd78ce449bb263c810d44592357557940cec9841945edb0b00f73dcd0207e376f',
  },
  'win32-x64': {
    name: 'pixi-x86_64-pc-windows-msvc.zip',
    sha256: 'a34af155965345ed9a6f123125bc3b482973956bcbbe0a2451798a4ba72d307b',
  },
};

// Keep pixi's config and cache inside our folder, apart from any pixi the user has installed
export const getPixiEnv = () => ({
  ...process.env,
  PIXI_HOME: path.join(getRootPath(), 'home'),
  PIXI_CACHE_DIR: path.join(getRootPath(), 'cache'),
  PIXI_NO_PROGRESS: 'true',
  PYTHONNOUSERSITE: '1',
});

/** Run a command, log its output, and resolve with stdout. Rejects with the end of stderr. */
export const run = (command, args, { env = getPixiEnv() } = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, windowsHide: true });
    // Don't leave an install running after the app exits
    const killChild = () => child.kill();
    process.once('exit', killChild);
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (data) => {
      stdout += data;
    });
    child.stderr.on('data', (data) => {
      stderr += data;
      console.debug(data.toString().trim());
    });
    child.on('error', (error) => {
      process.removeListener('exit', killChild);
      reject(new PixiError(error.message));
    });
    child.on('close', (code, signal) => {
      process.removeListener('exit', killChild);
      if (code === 0) resolve(stdout);
      else {
        const name = path.basename(command);
        const detail = (stderr || stdout).trim().slice(-2000);
        reject(new PixiError(`${name} failed (${signal ?? code}).\n${detail}`));
      }
    });
  });

/** Run a pixi subcommand on CEA's environment. */
export const runPixi = (command, args = []) =>
  run(getPixiPath(), [
    command,
    // Never re-solve: that needs the CEA source and would change the pinned versions
    '--locked',
    '--manifest-path',
    getManifestPath(),
    '--environment',
    'prod',
    ...args,
  ]);

const hasPinnedPixi = async () => {
  if (!existsSync(getPixiPath())) return false;
  try {
    const version = await run(getPixiPath(), ['--version']);
    return version.trim() === `pixi ${PIXI_VERSION}`;
  } catch {
    return false;
  }
};

export const ensurePixi = async (onProgress) => {
  if (await hasPinnedPixi()) return;

  const asset = PIXI_ASSETS[`${process.platform}-${process.arch}`];
  if (!asset) {
    throw new PixiError(
      `CEA Desktop does not support ${process.platform} (${process.arch}).`,
    );
  }

  const pixiPath = getPixiPath();
  const binDir = path.dirname(pixiPath);
  const archivePath = path.join(binDir, asset.name);
  const extractDir = path.join(binDir, 'extract');

  await downloadFile(
    `https://github.com/prefix-dev/pixi/releases/download/v${PIXI_VERSION}/${asset.name}`,
    archivePath,
    { sha256: asset.sha256, onProgress },
  );

  try {
    await rm(extractDir, { recursive: true, force: true });
    await mkdir(extractDir, { recursive: true });
    // Windows ships bsdtar, which also reads zip files
    const tar =
      process.platform === 'win32'
        ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/tar.exe')
        : '/usr/bin/tar';
    await run(tar, ['-xf', archivePath, '-C', extractDir]);
    const extracted = path.join(extractDir, path.basename(pixiPath));
    if (process.platform !== 'win32') await chmod(extracted, 0o755);
    await rename(extracted, pixiPath);
  } finally {
    await rm(extractDir, { recursive: true, force: true });
    await rm(archivePath, { force: true });
  }

  if (!(await hasPinnedPixi())) throw new PixiError('Unable to run pixi.');
};
