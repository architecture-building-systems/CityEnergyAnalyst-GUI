import { act, fireEvent, render, screen } from '@testing-library/react';

import { useCanvasStore } from '../stores/canvasStore';
import { fitPlotToParent } from '../utils/plotResize';
import PlotSlotCard from './PlotSlotCard';

vi.mock('../utils/plotResize', () => ({
  fitPlotToParent: vi.fn(),
}));

let latestOnCaption = null;
vi.mock('./CanvasPlot', () => ({
  default: ({ onCaption }) => {
    latestOnCaption = onCaption;
    return <div className="plotly-graph-div" data-testid="canvas-plot" />;
  },
}));

describe('PlotSlotCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    latestOnCaption = null;
    act(() => {
      useCanvasStore.setState({ enableEdit: true });
    });
  });

  it('splits comma-bearing captions into primary and secondary titles and updates on caption change', () => {
    render(
      <PlotSlotCard
        project="/p"
        scenarioContext={{ scenarioName: 'baseline' }}
        plotConfig={{ script: 'plot-demand', parameters: {} }}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    act(() => {
      latestOnCaption('Total Energy Demand, Year 2030');
    });
    expect(screen.getByText('Total Energy Demand')).toBeInTheDocument();
    expect(screen.getByText('Year 2030')).toBeInTheDocument();

    act(() => {
      latestOnCaption('Simple Title');
    });
    expect(screen.getByText('Simple Title')).toBeInTheDocument();
    expect(screen.queryByText('Year 2030')).not.toBeInTheDocument();
  });

  it('appends | whatif suffix for single what-if picks only', () => {
    const { rerender } = render(
      <PlotSlotCard
        project="/p"
        scenarioContext={{ scenarioName: 'baseline' }}
        plotConfig={{
          script: 'plot-demand',
          parameters: { 'what-if-name': ['retrofit-a'] },
        }}
        onEdit={vi.fn()}
      />,
    );

    act(() => {
      latestOnCaption('Total Demand, MWh');
    });
    expect(screen.getByText('MWh')).toBeInTheDocument();
    expect(screen.getByText('|')).toBeInTheDocument();
    expect(screen.getByText('retrofit-a')).toBeInTheDocument();

    // Multi-pick omits the suffix.
    rerender(
      <PlotSlotCard
        project="/p"
        scenarioContext={{ scenarioName: 'baseline' }}
        plotConfig={{
          script: 'plot-demand',
          parameters: { 'what-if-name': ['retrofit-a', 'retrofit-b'] },
        }}
        onEdit={vi.fn()}
      />,
    );
    expect(screen.queryByText('retrofit-a')).not.toBeInTheDocument();
    expect(screen.queryByText('|')).not.toBeInTheDocument();
  });

  it('refits plot divs when Refresh is clicked', () => {
    render(
      <PlotSlotCard
        project="/p"
        scenarioContext={{ scenarioName: 'baseline' }}
        plotConfig={{ script: 'plot-demand', parameters: {} }}
        onEdit={vi.fn()}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Refit chart to its container' }),
    );
    expect(fitPlotToParent).toHaveBeenCalledWith(
      screen.getByTestId('canvas-plot'),
    );
  });
});
