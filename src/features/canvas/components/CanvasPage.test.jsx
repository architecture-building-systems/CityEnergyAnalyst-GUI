import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { useProjectStore } from 'features/project/stores/projectStore';
import { useCanvasStore } from '../stores/canvasStore';
import CanvasPage from './CanvasPage';

vi.mock('../hooks/useCanvasPersistence', () => ({
  useCanvasPersistence: vi.fn(),
}));
vi.mock('../hooks/useResumeLastCanvas', () => ({
  useResumeLastCanvas: vi.fn(),
}));
vi.mock('./NavigatorCard', () => ({ default: () => null }));
vi.mock('./BottomCard', () => ({
  default: ({ activeMapCardId }) => (
    <div data-testid="bottom-card" data-map-card-id={activeMapCardId ?? ''} />
  ),
}));
vi.mock('./PlotEditModal', () => ({
  default: ({ open }) => (
    <div data-testid="plot-edit-modal" data-open={String(open)} />
  ),
}));
vi.mock('./LaunchView', () => ({
  default: function LaunchViewStub({
    onOpenDrawer,
    onOpenMapBottom,
    onOpenKpiPicker,
  }) {
    const cards = useCanvasStore((s) => s.launchCards);
    return (
      <div data-testid="launch-view">
        {cards.map((c) => (
          <div key={c.id} data-card-id={c.id} />
        ))}
        <button
          type="button"
          onClick={() => onOpenDrawer({ plotConfig: { script: 's1' } })}
        >
          Open Drawer
        </button>
        <button type="button" onClick={() => onOpenMapBottom('map-1', null)}>
          Open Map Bottom
        </button>
        <button
          type="button"
          onClick={() =>
            onOpenKpiPicker({
              columnIndex: 'launch',
              targetCardId: 'MAP',
              direction: 'right',
              initialKpiId: 'demand.custom',
            })
          }
        >
          Open KPI Picker
        </button>
      </div>
    );
  },
}));
vi.mock('./ComparisonView', () => ({
  default: ({ onOpenDrawer, onOpenMapBottom }) => (
    <div data-testid="comparison-view">
      <button
        type="button"
        onClick={() => onOpenDrawer({ plotConfig: { script: 's1' } })}
      >
        Open Drawer
      </button>
      <button type="button" onClick={() => onOpenMapBottom('map-1', 0)}>
        Open Map Bottom
      </button>
    </div>
  ),
}));
vi.mock('./KpiPicker', () => ({
  default: ({
    open,
    onCancel,
    onConfirm,
    scenario,
    childScenario,
    initialFeature,
    initialKpiId,
  }) => (
    <div
      data-testid="kpi-picker"
      data-open={String(open)}
      data-scenario={scenario ?? ''}
      data-child-scenario={childScenario ? JSON.stringify(childScenario) : ''}
      data-initial-feature={initialFeature ?? ''}
      data-initial-kpi-id={initialKpiId ?? ''}
    >
      <button
        type="button"
        onClick={() => onConfirm('demand.total', { plan: 'p1' }, null)}
      >
        Confirm KPI
      </button>
      <button type="button" onClick={onCancel}>
        Cancel KPI
      </button>
    </div>
  ),
}));

const renderCanvas = (initialEntry = '/canvas') =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <CanvasPage />
    </MemoryRouter>,
  );

describe('CanvasPage focusFeature & KpiPicker coordination', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useProjectStore.setState({ project: '/p', scenario: 'baseline' });
    act(() => {
      useCanvasStore.getState().applyLoadedCanvas({
        canvasName: 'My Canvas',
        view: 'launch',
        parentScenario: 'baseline',
        columns: [],
        launchCards: [],
        columnCards: {},
        enableEdit: true,
      });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens KpiPicker from ?focusFeature when no matching card exists and forwards effective anchor column scenario', () => {
    act(() => {
      useCanvasStore.getState().applyLoadedCanvas({
        canvasName: 'Pathway Canvas',
        view: 'pathway-single',
        parentScenario: 'baseline',
        columns: [
          {
            type: 'pathway-state',
            pathwayName: 'pw1',
            year: 2030,
            scenario: 'baseline/outputs/pathways/pw1/state_2030',
          },
        ],
        columnCards: { 0: [] },
        enableEdit: true,
      });
    });

    const addCardSpy = vi.spyOn(useCanvasStore.getState(), 'addCard');
    renderCanvas('/canvas?focusFeature=demand');

    const picker = screen.getByTestId('kpi-picker');
    expect(picker).toHaveAttribute('data-open', 'true');
    expect(picker).toHaveAttribute('data-initial-feature', 'demand');
    expect(picker).toHaveAttribute('data-scenario', 'baseline');
    expect(picker).toHaveAttribute(
      'data-child-scenario',
      JSON.stringify({ pathway_name: 'pw1', year: 2030 }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Confirm KPI' }));
    expect(addCardSpy).toHaveBeenCalledWith(0, {
      targetCardId: 'MAP',
      direction: 'right',
      type: 'kpi',
      kpiId: 'demand.total',
      locatorArgs: { plan: 'p1' },
      displayUnit: null,
    });
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'false',
    );
    addCardSpy.mockRestore();
  });

  it('consumes focusFeature on cancel, openDrawer, openMapBottom, enableEdit off, and loadVersion bump', () => {
    // 1. Cancel
    renderCanvas('/canvas?focusFeature=demand');
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel KPI' }));
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'false',
    );
    cleanup();

    // 2. openDrawer
    renderCanvas('/canvas?focusFeature=demand');
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open Drawer' }));
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'false',
    );
    expect(screen.getByTestId('plot-edit-modal')).toHaveAttribute(
      'data-open',
      'true',
    );
    cleanup();

    // 3. openMapBottom
    renderCanvas('/canvas?focusFeature=demand');
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open Map Bottom' }));
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'false',
    );
    expect(screen.getByTestId('bottom-card')).toHaveAttribute(
      'data-map-card-id',
      'map-1',
    );
    cleanup();

    // 4. enableEdit -> false
    renderCanvas('/canvas?focusFeature=demand');
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'true',
    );
    act(() => {
      useCanvasStore.setState({ enableEdit: false });
    });
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'false',
    );
    cleanup();

    // 5. loadVersion bump
    act(() => {
      useCanvasStore.setState({ enableEdit: true });
    });
    renderCanvas('/canvas?focusFeature=demand');
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'true',
    );
    act(() => {
      useCanvasStore.setState((s) => ({ loadVersion: s.loadVersion + 1 }));
    });
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'false',
    );
  });

  it('scrolls and flashes matching KPI card without opening KpiPicker when match exists', () => {
    vi.useFakeTimers();
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb) => {
        cb(0);
        return 1;
      });
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    act(() => {
      useCanvasStore.getState().applyLoadedCanvas({
        canvasName: 'My Canvas',
        view: 'launch',
        parentScenario: 'baseline',
        columns: [],
        launchCards: [{ id: 'card-kpi-1', type: 'kpi', kpiId: 'demand.eui' }],
        columnCards: {},
        enableEdit: true,
      });
    });

    renderCanvas('/canvas?focusFeature=demand');

    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'false',
    );
    const cardEl = document.querySelector('[data-card-id="card-kpi-1"]');
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'center',
    });
    expect(cardEl).toHaveClass('cea-card-flash');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(cardEl).not.toHaveClass('cea-card-flash');

    rafSpy.mockRestore();
  });

  it('preserves ?focusFeature across async canvas hydration on mount', () => {
    act(() => {
      useCanvasStore.setState({
        canvasName: null,
        view: 'launch',
        columns: [],
        launchCards: [],
        columnCards: {},
        enableEdit: true,
      });
    });

    renderCanvas('/canvas?focusFeature=demand');
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'false',
    );

    // Async resume finishes: canvasName transitions null -> 'My Canvas' and loadVersion bumps.
    act(() => {
      useCanvasStore.getState().applyLoadedCanvas({
        canvasName: 'My Canvas',
        view: 'launch',
        parentScenario: 'baseline',
        columns: [],
        launchCards: [],
        columnCards: {},
        enableEdit: true,
      });
    });

    const picker = screen.getByTestId('kpi-picker');
    expect(picker).toHaveAttribute('data-open', 'true');
    expect(picker).toHaveAttribute('data-initial-feature', 'demand');
  });

  it('does not open KpiPicker on read-only resumed canvas (enableEdit: false), while still scrolling/flashing matching card', () => {
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb) => {
        cb(0);
        return 1;
      });
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    act(() => {
      useCanvasStore.setState({
        canvasName: null,
        view: 'launch',
        columns: [],
        launchCards: [],
        columnCards: {},
        enableEdit: true,
      });
    });

    renderCanvas('/canvas?focusFeature=demand');
    act(() => {
      useCanvasStore.getState().applyLoadedCanvas({
        canvasName: 'Read Only Canvas',
        view: 'launch',
        parentScenario: 'baseline',
        columns: [],
        launchCards: [],
        columnCards: {},
        enableEdit: false,
      });
    });

    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'false',
    );
    // Toggling enableEdit ON later must not pop open KpiPicker from stale ?focusFeature.
    act(() => {
      useCanvasStore.setState({ enableEdit: true });
    });
    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'false',
    );
    cleanup();

    // With a matching card on a read-only resumed canvas, focusMatch still scrolls + flashes.
    act(() => {
      useCanvasStore.setState({
        canvasName: null,
        view: 'launch',
        columns: [],
        launchCards: [],
        columnCards: {},
        enableEdit: true,
      });
    });

    renderCanvas('/canvas?focusFeature=demand');
    act(() => {
      useCanvasStore.getState().applyLoadedCanvas({
        canvasName: 'Read Only Canvas',
        view: 'launch',
        parentScenario: 'baseline',
        columns: [],
        launchCards: [{ id: 'card-ro-1', type: 'kpi', kpiId: 'demand.eui' }],
        columnCards: {},
        enableEdit: false,
      });
    });

    expect(screen.getByTestId('kpi-picker')).toHaveAttribute(
      'data-open',
      'false',
    );
    const cardEl = document.querySelector('[data-card-id="card-ro-1"]');
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'center',
    });
    expect(cardEl).toHaveClass('cea-card-flash');

    rafSpy.mockRestore();
  });
});
