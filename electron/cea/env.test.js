import { createHash } from 'crypto';
import { existsSync } from 'fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const folders = vi.hoisted(() => ({ userData: '', documents: '' }));
vi.mock('electron', () => ({ app: { getPath: (name) => folders[name] } }));

import { downloadFile } from '../download.js';
import { getCEAenv, parseChecksums } from './env.js';
import { findLegacyEnv, removeLegacyEnv } from './legacy.js';
import { getPrefixPath, getPythonPath, getRootPath } from './paths.js';

const write = async (file, content = '') => {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
};

const installCEA = (prefix, directUrl) =>
  write(
    path.join(
      prefix,
      'lib/python3.12/site-packages/cityenergyanalyst-4.0.0b9.dist-info/direct_url.json',
    ),
    JSON.stringify(directUrl),
  );

let base;
beforeEach(async () => {
  base = await mkdtemp(path.join(os.tmpdir(), 'cea env '));
  folders.userData = path.join(base, 'userData');
  folders.documents = path.join(base, 'Documents');
  vi.stubEnv('LOCALAPPDATA', path.join(base, 'Local'));
  vi.spyOn(console, 'debug').mockImplementation(() => {});
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(base, { recursive: true, force: true });
});

describe('parseChecksums', () => {
  it('reads sha256sum output and ignores names that are paths', () => {
    const sum = 'a'.repeat(64);
    expect(
      parseChecksums(
        `${sum}  pixi.lock\r\n${sum} *cea-4.0.0b9-py3-none-any.whl\n${sum}  ../evil\nnonsense\n`,
      ),
    ).toEqual({ 'pixi.lock': sum, 'cea-4.0.0b9-py3-none-any.whl': sum });
  });
});

describe('getCEAenv', () => {
  it('treats an environment without a ready marker as missing', async () => {
    await write(getPythonPath());
    expect(await getCEAenv()).toBeNull();
  });

  it('treats a marker without an environment as missing', async () => {
    await write(path.join(getRootPath(), 'ready.json'), '{"version":"1"}');
    expect(await getCEAenv()).toBeNull();
  });

  it('reports the version and whether CEA is a development install', async () => {
    await write(getPythonPath());
    await write(path.join(getRootPath(), 'ready.json'), '{"version":"1"}');
    await installCEA(getPrefixPath(), { url: 'file:///a.whl' });
    expect(await getCEAenv()).toEqual({ version: '1', editable: false });

    await installCEA(getPrefixPath(), { dir_info: { editable: true } });
    expect(await getCEAenv()).toEqual({ version: '1', editable: true });
  });
});

describe('legacy environment', () => {
  const inRoot = (...parts) =>
    path.join(folders.documents, 'CityEnergyAnalyst', ...parts);

  beforeEach(async () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('darwin');
    await write(inRoot('envs/cea/conda-meta/history'));
    await write(inRoot('envs/other/conda-meta/history'));
    await write(inRoot('pkgs/numpy/file'));
    await write(inRoot('conda-lock.yml'));
    await write(inRoot('My project/baseline/inputs/zone.shp'));
  });

  it('removes only what the app created', async () => {
    expect(await findLegacyEnv()).toEqual({ root: inRoot(), removable: true });
    await removeLegacyEnv();

    expect(await findLegacyEnv()).toBeNull();
    expect(existsSync(inRoot('envs/cea'))).toBe(false);
    expect(existsSync(inRoot('pkgs'))).toBe(false);
    expect(existsSync(inRoot('conda-lock.yml'))).toBe(false);
    expect(existsSync(inRoot('envs/other/conda-meta/history'))).toBe(true);
    expect(existsSync(inRoot('My project/baseline/inputs/zone.shp'))).toBe(
      true,
    );
  });

  it('removes only what the Windows installer created', async () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');
    folders.desktop = path.join(base, 'Desktop');
    folders.appData = path.join(base, 'Roaming');
    const root = path.join(base, 'Documents/CEA');
    const { execPath } = process;
    process.execPath = path.join(root, 'app/CEA-4 Desktop.exe');
    const removed = [
      'dependencies/micromamba/envs/cea/conda-meta/history',
      'dependencies/micromamba.exe',
      'Uninstall_CityEnergyAnalyst_4.0.0-beta.9.exe',
      'CEA Console.lnk',
      '../../Desktop/CEA Console.lnk',
    ].map((file) => path.join(root, file));
    const kept = [
      'app/CEA-4 Desktop.exe',
      'CEA Desktop.lnk',
      'My project/baseline/inputs/zone.shp',
    ].map((file) => path.join(root, file));

    try {
      for (const file of [...removed, ...kept]) await write(file);
      expect(await findLegacyEnv()).toEqual({ root, removable: true });
      await removeLegacyEnv();
      expect(removed.filter(existsSync)).toEqual([]);
      expect(kept.filter((file) => !existsSync(file))).toEqual([]);
    } finally {
      process.execPath = execPath;
    }
  });

  it('does not offer to remove a development install', async () => {
    await installCEA(inRoot('envs/cea'), { dir_info: { editable: true } });
    expect((await findLegacyEnv()).removable).toBe(false);
  });

  it('recognises development installs made by older versions of pip', async () => {
    await write(
      inRoot('envs/cea/lib/python3.8/site-packages/CityEnergyAnalyst.egg-link'),
    );
    expect((await findLegacyEnv()).removable).toBe(false);
  });
});

describe('downloadFile', () => {
  const sha256 = createHash('sha256').update('new').digest('hex');

  it('replaces the file once the download is verified', async () => {
    vi.stubGlobal('fetch', async () => new Response('new'));
    const dest = path.join(base, 'a/b/file');
    await downloadFile('https://test/file', dest, { sha256 });
    expect(await readFile(dest, 'utf-8')).toBe('new');
  });

  it('keeps the existing file if the checksum is wrong', async () => {
    vi.stubGlobal('fetch', async () => new Response('tampered'));
    const dest = path.join(base, 'file');
    await write(dest, 'old');
    await expect(
      downloadFile('https://test/file', dest, { sha256 }),
    ).rejects.toThrow('Checksum');
    expect(await readFile(dest, 'utf-8')).toBe('old');
    expect(existsSync(`${dest}.partial`)).toBe(false);
  });
});
