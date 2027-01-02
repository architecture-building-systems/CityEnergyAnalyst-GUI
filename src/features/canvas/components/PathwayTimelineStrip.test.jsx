import { useEffect, useRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { useProjectStore } from 'features/project/stores/projectStore';
import { useCanvasStore } from '../stores/canvasStore';
import PathwayTimelineStrip from './PathwayTimelineStrip';

vi.mock('./CanvasPlot', () => ({
  default: function CanvasPlotStub({ onPlotReady, onCaption }) {
    const divRef = useRef(null);
    const callbacksRef = useRef({ onPlotReady, onCaption });
    useEffect(() => {
      callbacksRef.current = { onPlotReady, onCaption };
    });

    useEffect(() => {
      const div = divRef.current;
      if (!div) return;
      div.data = [{ x: [2020, 2030, 2050] }];
      div._fullLayout = {
        xaxis: {
          type: 'numeric',
          l2p: (val) => (val - 2020) * 5,
          _offset: 0,
        },
        margin: { t: 10, b: 20 },
        height: 200,
        _size: { h: 170 },
      };
      callbacksRef.current.onCaption?.('Cumulative Emissions');
      callbacksRef.current.onPlotReady?.(div);
    }, []);

    return (
      <div ref={divRef} className="plotly-graph-div">
        <svg className="main-svg" />
      </div>
    );
  },
}));

describe('PathwayTimelineStrip', () => {
  let rafSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    window.Plotly = { relayout: vi.fn() };
    rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb) => {
        cb(0);
        return 1;
      });
    useProjectStore.setState({ project: '/p', scenario: 'baseline' });
    act(() => {
      useCanvasStore.setState({
        view: 'pathway-single',
        parentScenario: 'baseline',
        enableEdit: true,
        pathwayTimelinePlotConfig: null,
        comparisonSetup: {
          kind: 'pathway-single',
          pathwayName: 'S1',
          stateYears: [2030],
        },
      });
    });
  });

  afterEach(() => {
    rafSpy.mockRestore();
  });

  it('updates stateYearsRef after commit and re-measures connectors when stateYears changes', () => {
    const { container } = render(
      <div>
        <PathwayTimelineStrip onOpenDrawer={vi.fn()} />
        <div className="columns-row">
          <div>
            <div>
              <div>
                <div>Y_2030</div>
              </div>
            </div>
          </div>
          <div>
            <div>
              <div>
                <div>Y_2050</div>
              </div>
            </div>
          </div>
        </div>
      </div>,
    );

    // Initial stateYears = [2030] -> 1 connector circle.
    expect(container.querySelectorAll('svg circle')).toHaveLength(1);

    // Update stateYears in store -> ref updates after commit and connector re-measures to 2 circles.
    act(() => {
      useCanvasStore.setState({
        comparisonSetup: {
          kind: 'pathway-single',
          pathwayName: 'S1',
          stateYears: [2030, 2050],
        },
      });
    });

    expect(container.querySelectorAll('svg circle')).toHaveLength(2);
  });

  it('opens drawer with scenarioOverride and locked pathway field on Edit', () => {
    const onOpenDrawer = vi.fn();
    render(<PathwayTimelineStrip onOpenDrawer={onOpenDrawer} />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Edit pathway emission timeline' }),
    );

    expect(onOpenDrawer).toHaveBeenCalledWith(
      expect.objectContaining({
        allowBack: false,
        extraReadonlyFields: ['existing-pathway-names'],
        scenarioOverride: { project: '/p', scenarioName: 'baseline' },
        plotConfig: expect.objectContaining({
          script: 'plot-pathway-emission-timeline',
          parameters: expect.objectContaining({
            'existing-pathway-names': ['S1'],
          }),
        }),
      }),
    );
  });
});
