import { act, fireEvent, render, screen } from '@testing-library/react';

import PlotEditModal from './PlotEditModal';

const mockSetActiveCategory = vi.fn();
const mockSetSelectedMapLayer = vi.fn();

vi.mock('features/project/components/Cards/plot-tool', () => ({
  PlotChoices: ({ onSelected }) => (
    <div data-testid="plot-choices">
      <button type="button" onClick={() => onSelected('plot-b')}>
        Pick B
      </button>
    </div>
  ),
  PlotTool: ({ script, onRunOverride }) => (
    <div data-testid="plot-tool">
      <span>script:{script}</span>
      <button type="button" onClick={() => onRunOverride({ foo: 'bar' })}>
        Run
      </button>
    </div>
  ),
}));

vi.mock('features/project/components/Cards/MapLayersCard/store', () => ({
  useMapLayerCategories: () => ({ categories: [] }),
  useSetActiveMapCategory: () => mockSetActiveCategory,
}));

vi.mock('features/map/stores/mapStore', () => ({
  useMapStore: (sel) => sel({ setSelectedMapLayer: mockSetSelectedMapLayer }),
}));

vi.mock('features/project/stores/tool-card', () => ({
  useToolCardStore: { setState: vi.fn() },
}));

describe('PlotEditModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resets back to plotConfig.script after Back -> Collapse -> reopen', () => {
    const plotConfig = { script: 'plot-a', parameters: {} };
    const onCancel = vi.fn();
    const { rerender } = render(
      <PlotEditModal
        open={true}
        plotConfig={plotConfig}
        onSave={vi.fn()}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByTestId('plot-tool')).toHaveTextContent('script:plot-a');

    // Click Back -> PlotChoices shown.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('plot-choices')).toBeInTheDocument();

    // Click Collapse -> parent closes, then reopens with same plotConfig.
    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <PlotEditModal
        open={false}
        plotConfig={plotConfig}
        onSave={vi.fn()}
        onCancel={onCancel}
      />,
    );
    rerender(
      <PlotEditModal
        open={true}
        plotConfig={plotConfig}
        onSave={vi.fn()}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByTestId('plot-tool')).toHaveTextContent('script:plot-a');
  });

  it('preserves script during 350ms fade-out on external close, then clears it', () => {
    vi.useFakeTimers();
    const plotConfig = { script: 'plot-a' };

    const { rerender } = render(
      <PlotEditModal
        open={true}
        plotConfig={plotConfig}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByTestId('plot-tool')).toHaveTextContent('script:plot-a');

    // External close (e.g. openKpiPicker / enableEdit off).
    rerender(
      <PlotEditModal
        open={false}
        plotConfig={plotConfig}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    // Before 350ms: PlotTool still mounted (no flash to PlotChoices).
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.getByTestId('plot-tool')).toHaveTextContent('script:plot-a');

    // After 350ms: script cleared -> PlotChoices.
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByTestId('plot-choices')).toBeInTheDocument();
  });

  it('resets to plotConfig.script and cancels pending close timer on rapid reopen (<350ms)', () => {
    vi.useFakeTimers();
    const plotConfig = { script: 'plot-a' };

    const { rerender } = render(
      <PlotEditModal
        open={true}
        plotConfig={plotConfig}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    // User clicks Back to clear script, then closes.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('plot-choices')).toBeInTheDocument();

    rerender(
      <PlotEditModal
        open={false}
        plotConfig={plotConfig}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    // Advance 200ms (< 350ms), then rapidly reopen with the same plotConfig.
    act(() => {
      vi.advanceTimersByTime(200);
    });
    rerender(
      <PlotEditModal
        open={true}
        plotConfig={plotConfig}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByTestId('plot-tool')).toHaveTextContent('script:plot-a');

    // Advancing past the original 350ms mark must NOT wipe the reopened script.
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByTestId('plot-tool')).toHaveTextContent('script:plot-a');
  });
});
