import { beforeEach, describe, expect, it, vi } from 'vitest';

const answers = vi.hoisted(() => []);
vi.mock('electron', () => ({
  app: { getVersion: () => '2' },
  dialog: {
    showMessageBox: vi.fn(async (_window, { buttons }) => ({
      response: buttons.indexOf(answers.shift()),
    })),
  },
}));
vi.mock('../log.js', () => ({ openLog: vi.fn() }));
vi.mock('./env.js', () => ({
  REQUIRED_DISK_SPACE: 6,
  getCEAenv: vi.fn(async () => null),
  getFreeDiskSpace: vi.fn(async () => 7),
  removeCEAenv: vi.fn(),
  setupCEAenv: vi.fn(),
}));
vi.mock('./legacy.js', () => ({
  findLegacyEnv: vi.fn(async () => null),
  removeLegacyEnv: vi.fn(),
}));

import { openLog } from '../log.js';
import { getFreeDiskSpace, removeCEAenv, setupCEAenv } from './env.js';
import { findLegacyEnv, removeLegacyEnv } from './legacy.js';
import { prepareCEAenv } from './setup.js';

const prepare = () =>
  prepareCEAenv({ window: null, online: true, onStage: () => {} });

beforeEach(() => {
  vi.clearAllMocks();
  answers.length = 0;
  vi.spyOn(console, 'debug').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('disk space', () => {
  it('keeps an interrupted setup when there is room to finish it', async () => {
    await prepare();
    expect(removeCEAenv).not.toHaveBeenCalled();
    expect(setupCEAenv).toHaveBeenCalled();
  });

  it('clears an interrupted setup when that makes enough room', async () => {
    getFreeDiskSpace.mockResolvedValueOnce(3);
    await prepare();
    expect(removeCEAenv).toHaveBeenCalled();
    expect(setupCEAenv).toHaveBeenCalled();
  });

  it('stops if there is still not enough room', async () => {
    getFreeDiskSpace.mockResolvedValueOnce(3).mockResolvedValueOnce(3);
    await expect(prepare()).rejects.toThrow('free disk space');
    expect(setupCEAenv).not.toHaveBeenCalled();
  });
});

describe('failed setup', () => {
  it('asks again after showing the logs', async () => {
    setupCEAenv.mockRejectedValueOnce(new Error('offline'));
    answers.push('Show logs', 'Retry');
    expect(await prepare()).toBe(true);
    expect(openLog).toHaveBeenCalledTimes(1);
    expect(setupCEAenv).toHaveBeenCalledTimes(2);
  });

  it('keeps the old environment when the user exits', async () => {
    findLegacyEnv.mockResolvedValueOnce({ root: '/old', removable: true });
    setupCEAenv.mockRejectedValueOnce(new Error('offline'));
    answers.push('Set up and remove old', 'Exit');
    await expect(prepare()).rejects.toMatchObject({ userNotified: true });
    expect(removeLegacyEnv).not.toHaveBeenCalled();
  });
});
