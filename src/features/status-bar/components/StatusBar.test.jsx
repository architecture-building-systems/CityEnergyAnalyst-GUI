import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import useJobsStore from 'features/jobs/stores/jobsStore';
import { useSelectPlotTool } from 'features/project/stores/tool-card';

import StatusBar from './StatusBar';

const listeners = new Map();
const mockSocket = {
  on: vi.fn((event, handler) => {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(handler);
  }),
  off: vi.fn((event, handler) => {
    listeners.get(event)?.delete(handler);
  }),
  emitServer: (event, payload) => {
    for (const handler of listeners.get(event) ?? []) {
      handler(payload);
    }
  },
};

vi.mock('lib/socket', () => ({
  getSocket: () => mockSocket,
  waitForConnection: (cb) => cb(),
}));

vi.mock('features/jobs/stores/jobsStore', () => ({
  default: vi.fn(),
}));

vi.mock('features/project/stores/tool-card', () => ({
  useSelectPlotTool: vi.fn(),
}));

vi.mock('features/project/components/Cards/MapLayersCard/store', () => ({
  MAP_LAYER_CATEGORIES_QUERY_KEY: ['map-layer-categories'],
  useSetActiveMapCategory: () => vi.fn(),
}));

vi.mock('features/map/stores/mapStore', () => ({
  useMapStore: (selector) =>
    selector({
      setMapLayerParameters: vi.fn(),
      setSelectedMapLayer: vi.fn(),
      bumpChoicesRevision: vi.fn(),
    }),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    invalidateQueries: vi.fn(),
  }),
}));

vi.mock('stores/useServerVersionQuery', () => ({
  useServerVersionQuery: () => ({ data: '4.0.0' }),
}));

vi.mock('stores/useUserQuery', () => ({
  useIsValidUser: () => false,
}));

vi.mock('utils/electron', () => ({
  isElectron: () => false,
  openExternal: vi.fn(),
}));

vi.mock('features/jobs/components/Jobs/JobInfoModal', () => ({
  default: () => null,
}));

vi.mock('features/upload-download/components/DownloadManager', () => ({
  default: () => null,
}));

vi.mock('antd', async () => {
  const actual = await vi.importActual('antd');
  return {
    ...actual,
    notification: {
      config: vi.fn(),
      info: vi.fn(),
      success: vi.fn(),
      error: vi.fn(),
      destroy: vi.fn(),
    },
  };
});

describe('StatusBar', () => {
  beforeEach(() => {
    listeners.clear();
    mockSocket.on.mockClear();
    mockSocket.off.mockClear();
  });

  it('invokes the latest updateJob callback on cea-worker-success without re-subscribing socket listeners', () => {
    const firstUpdateJob = vi.fn();
    const secondUpdateJob = vi.fn();
    const firstSelectPlotTool = vi.fn();
    const secondSelectPlotTool = vi.fn();

    useJobsStore.mockReturnValue({
      updateJob: firstUpdateJob,
      dismissJob: vi.fn(),
    });
    useSelectPlotTool.mockReturnValue(firstSelectPlotTool);

    const { rerender } = render(<StatusBar />);

    const initialSuccessOnCount = mockSocket.on.mock.calls.filter(
      ([event]) => event === 'cea-worker-success',
    ).length;
    expect(initialSuccessOnCount).toBe(1);

    useJobsStore.mockReturnValue({
      updateJob: secondUpdateJob,
      dismissJob: vi.fn(),
    });
    useSelectPlotTool.mockReturnValue(secondSelectPlotTool);

    rerender(<StatusBar />);

    // Socket listener was not re-subscribed on re-render
    const afterRerenderSuccessOnCount = mockSocket.on.mock.calls.filter(
      ([event]) => event === 'cea-worker-success',
    ).length;
    expect(afterRerenderSuccessOnCount).toBe(1);

    const job = {
      id: 'job-abcdef12',
      script: 'demand',
      script_label: 'Demand',
    };

    act(() => {
      mockSocket.emitServer('cea-worker-success', job);
    });

    expect(firstUpdateJob).not.toHaveBeenCalled();
    expect(secondUpdateJob).toHaveBeenCalledWith(job);
  });
});
