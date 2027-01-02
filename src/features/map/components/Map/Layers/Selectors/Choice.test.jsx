import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useMapStore } from 'features/map/stores/mapStore';
import { getScenarioClient } from 'lib/api/axios';
import {
  useScopedMapLayerParameters,
  useScopedProjectScenario,
  useScopedSelectedCategoryInfo,
} from 'features/canvas/components/mapInstance';

import ChoiceSelector from './Choice';

vi.mock('lib/api/axios', () => ({
  getScenarioClient: vi.fn(),
}));

vi.mock('features/canvas/components/mapInstance', () => ({
  useScopedProjectScenario: vi.fn(),
  useScopedMapLayerParameters: vi.fn(),
  useScopedSelectedCategoryInfo: vi.fn(),
}));

vi.mock('assets/icons', () => ({
  BinAnimationIcon: (props) => <span data-testid="bin-icon" {...props} />,
}));

vi.mock('./DeleteChoiceModal', () => ({
  default: () => null,
}));

const deferred = () => {
  let resolveFn;
  let rejectFn;
  const promise = new Promise((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
};

const initialMapState = useMapStore.getInitialState();

describe('ChoiceSelector', () => {
  let postMock;

  beforeEach(() => {
    useMapStore.setState(initialMapState, true);
    postMock = vi.fn();
    getScenarioClient.mockReturnValue({ post: postMock });
    useScopedProjectScenario.mockReturnValue({
      project: '/proj',
      scenarioName: 'scenario-A',
      childScenario: null,
    });
    useScopedMapLayerParameters.mockReturnValue({});
    useScopedSelectedCategoryInfo.mockReturnValue({ name: 'demand' });
  });

  it('does not invoke onChange(null) or onChange([]) while /choices is still loading', async () => {
    const pending = deferred();
    postMock.mockReturnValue(pending.promise);
    const onChange = vi.fn();

    const { rerender } = render(
      <ChoiceSelector
        parameterName="whatif_name"
        label="What-if"
        layerName="demand"
        onChange={onChange}
      />,
    );

    // Flush microtasks without resolving /choices
    await act(async () => {
      await Promise.resolve();
    });

    expect(onChange).not.toHaveBeenCalled();

    // Also verify multi=true does not call onChange([]) before resolving
    const onChangeMulti = vi.fn();
    rerender(
      <ChoiceSelector
        parameterName="whatif_name"
        label="What-if"
        layerName="demand"
        multi
        onChange={onChangeMulti}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(onChangeMulti).not.toHaveBeenCalled();

    await act(async () => {
      pending.resolve({ data: { choices: ['base'], default: 'base' } });
    });
  });

  it('ignores stale slow response when scenario changes before earlier fetch resolves', async () => {
    const slowA = deferred();
    const fastB = deferred();
    postMock
      .mockReturnValueOnce(slowA.promise)
      .mockReturnValueOnce(fastB.promise);

    const onChange = vi.fn();

    const { rerender } = render(
      <ChoiceSelector
        parameterName="network-name"
        label="Network"
        layerName="thermal-network"
        onChange={onChange}
      />,
    );

    expect(postMock).toHaveBeenCalledTimes(1);

    // Switch to scenario B before scenario A's /choices resolves
    useScopedProjectScenario.mockReturnValue({
      project: '/proj',
      scenarioName: 'scenario-B',
      childScenario: null,
    });
    rerender(
      <ChoiceSelector
        parameterName="network-name"
        label="Network"
        layerName="thermal-network"
        onChange={onChange}
      />,
    );

    expect(postMock).toHaveBeenCalledTimes(2);

    // Scenario B resolves first
    await act(async () => {
      fastB.resolve({
        data: { choices: ['net-B1', 'net-B2'], default: 'net-B1' },
      });
    });

    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith('net-B1');
    });

    onChange.mockClear();

    // Stale scenario A resolves afterwards — must be ignored
    await act(async () => {
      slowA.resolve({
        data: { choices: ['net-A1'], default: 'net-A1' },
      });
    });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('refetches and applies the new default when choicesRevision bumps', async () => {
    postMock
      .mockResolvedValueOnce({
        data: { choices: ['net-1'], default: 'net-1' },
      })
      .mockResolvedValueOnce({
        data: { choices: ['net-1', 'net-2'], default: 'net-2' },
      });

    const onChange = vi.fn();

    render(
      <ChoiceSelector
        parameterName="network-name"
        label="Network"
        layerName="thermal-network"
        onChange={onChange}
      />,
    );

    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith('net-1');
    });

    act(() => {
      useMapStore.getState().bumpChoicesRevision();
    });

    await waitFor(() => {
      expect(postMock).toHaveBeenCalledTimes(2);
      expect(onChange).toHaveBeenLastCalledWith('net-2');
    });
  });
});
