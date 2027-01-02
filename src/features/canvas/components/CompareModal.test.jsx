import { act, fireEvent, render, screen } from '@testing-library/react';

import { useProjectStore } from 'features/project/stores/projectStore';
import { useCanvasStore } from '../stores/canvasStore';
import CompareModal from './CompareModal';

const mockUseSiblingScenarios = vi.fn();

vi.mock('../hooks/useCanvasData', () => ({
  useSiblingScenarios: (...args) => mockUseSiblingScenarios(...args),
}));

describe('CompareModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useProjectStore.setState({ project: '/p', scenario: 'origin' });
    act(() => {
      useCanvasStore.setState({
        comparisonSetup: null,
        enterInterScenario: vi.fn(),
      });
    });
    mockUseSiblingScenarios.mockReturnValue({
      data: ['origin', 'scen-a', 'scen-b', 'scen-c', 'scen-d'],
    });
  });

  it('seeds initial picks immediately from comparisonSetup without a stale empty render', () => {
    act(() => {
      useCanvasStore.setState({
        comparisonSetup: { kind: 'inter-scenario', scenarios: ['scen-b'] },
      });
    });

    render(<CompareModal open={true} onCancel={vi.fn()} />);

    expect(screen.getByLabelText('scen-b')).toBeChecked();
    expect(screen.getByLabelText('scen-a')).not.toBeChecked();
    expect(
      screen.getByRole('button', { name: 'Compare 2 scenarios' }),
    ).toBeEnabled();
  });

  it('resets unconfirmed picks to comparisonSetup when closed and reopened', () => {
    act(() => {
      useCanvasStore.setState({
        comparisonSetup: { kind: 'inter-scenario', scenarios: ['scen-a'] },
      });
    });

    const onCancel = vi.fn();
    const { rerender } = render(
      <CompareModal open={true} onCancel={onCancel} />,
    );

    // Check an unconfirmed scenario and click Cancel.
    fireEvent.click(screen.getByLabelText('scen-b'));
    expect(screen.getByLabelText('scen-b')).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Close and reopen -> unconfirmed 'scen-b' is discarded, 'scen-a' restored.
    rerender(<CompareModal open={false} onCancel={onCancel} />);
    rerender(<CompareModal open={true} onCancel={onCancel} />);

    expect(screen.getByLabelText('scen-a')).toBeChecked();
    expect(screen.getByLabelText('scen-b')).not.toBeChecked();
  });

  it('enforces max 3 sibling picks and confirms with origin first', () => {
    const enterInterScenario = vi.fn();
    act(() => {
      useCanvasStore.setState({ enterInterScenario });
    });
    const onCancel = vi.fn();

    render(<CompareModal open={true} onCancel={onCancel} />);

    fireEvent.click(screen.getByLabelText('scen-a'));
    fireEvent.click(screen.getByLabelText('scen-b'));
    fireEvent.click(screen.getByLabelText('scen-c'));

    expect(screen.getByLabelText('scen-d')).toBeDisabled();
    expect(
      screen.getByText('Maximum reached (4 columns).'),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Compare 4 scenarios' }),
    );
    expect(enterInterScenario).toHaveBeenCalledWith([
      'origin',
      'scen-a',
      'scen-b',
      'scen-c',
    ]);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
