import { spawn } from 'child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { exit: vi.fn() },
  dialog: { showMessageBoxSync: vi.fn() },
}));
vi.mock('../telemetry.js', () => ({ reportStartupFailure: vi.fn() }));
vi.mock('./env.js', () => ({ getActivatedEnv: async () => process.env }));
vi.mock('./paths.js', () => ({ getPythonPath: () => 'python' }));
// Stand in for the backend with a real process, so the real signals are tested
vi.mock('child_process', async (importOriginal) => {
  const original = await importOriginal();
  const mocked = { ...original, spawn: vi.fn() };
  return { ...mocked, default: mocked };
});

import { createCEAProcess, killCEAProcess } from './process.js';

const { spawn: realSpawn } = await vi.importActual('child_process');

const startBackend = async (script) => {
  let child;
  spawn.mockImplementation((_command, _args, options) => {
    child = realSpawn(process.execPath, ['-e', script], options);
    return child;
  });
  await createCEAProcess('http://backend.test', null, () => {});
  await new Promise((resolve) => child.stdout.once('data', resolve));
  return child;
};

const KEEP_RUNNING = `setInterval(() => {}, 1000); console.log('ready');`;

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ status: 503 })),
  );
  for (const level of ['log', 'debug', 'error']) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Windows shuts down through taskkill instead of signals
describe.skipIf(process.platform === 'win32')('killCEAProcess', () => {
  it('resolves as soon as the backend exits', async () => {
    const child = await startBackend(KEEP_RUNNING);
    await killCEAProcess(60000);
    expect(child.signalCode).toBe('SIGTERM');
  });

  it('force kills a backend that ignores the first signal', async () => {
    const child = await startBackend(
      `process.on('SIGTERM', () => {}); ${KEEP_RUNNING}`,
    );
    await killCEAProcess(200);
    await vi.waitFor(() => expect(child.signalCode).toBe('SIGKILL'));
  });

  it('resolves when no backend is running', async () => {
    await expect(killCEAProcess()).resolves.toBeUndefined();
  });
});
