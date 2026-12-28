import { app } from 'electron';
import path from 'path';

const isWindows = process.platform === 'win32';

// Everything CEA Desktop downloads lives under this one folder, so removing it removes it all.
export const getRootPath = () =>
  isWindows && process.env.LOCALAPPDATA
    ? // Short and not roaming: conda packages contain deep paths that can exceed MAX_PATH
      path.join(process.env.LOCALAPPDATA, 'cea-env')
    : path.join(app.getPath('userData'), 'cea-env');

export const getPixiPath = () =>
  path.join(getRootPath(), 'bin', isWindows ? 'pixi.exe' : 'pixi');

export const getManifestPath = () => path.join(getRootPath(), 'pyproject.toml');

export const getPrefixPath = () =>
  path.join(getRootPath(), '.pixi', 'envs', 'prod');

export const getPythonPath = () =>
  isWindows
    ? path.join(getPrefixPath(), 'python.exe')
    : path.join(getPrefixPath(), 'bin', 'python');
