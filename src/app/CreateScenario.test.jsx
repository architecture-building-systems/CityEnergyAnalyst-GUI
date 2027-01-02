import { useContext } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MapFormContext } from 'features/scenario/hooks/create-scenario-forms';
import { useCameraForBounds } from 'features/map/hooks';
import { calcBoundsAndCenter } from 'features/map/utils';

import CreateScenario from './CreateScenario';

let capturedEditableMapProps = null;
let capturedFormProps = null;
const setLocationMock = vi.fn();

vi.mock('features/map/components/Map/EditableMap', () => ({
  default: (props) => {
    capturedEditableMapProps = props;
    return (
      <div
        data-testid="editable-map"
        data-controller={String(props.controller)}
      />
    );
  },
}));

vi.mock('features/map/hooks', () => ({
  useCameraForBounds: vi.fn(),
}));

vi.mock('features/map/utils', () => ({
  calcBoundsAndCenter: vi.fn((zone) =>
    zone ? { boundingbox: [0, 0, 1, 1], latitude: 1, longitude: 1 } : undefined,
  ),
}));

vi.mock('features/scenario/components/scenario-list', () => ({
  ScenarioList: () => <div data-testid="scenario-list" />,
}));

vi.mock('features/scenario/components/create-scenario-form', () => ({
  CreateScenarioForm: ({ formIndex, onFormChange }) => {
    capturedFormProps = { formIndex, onFormChange };
    const ctx = useContext(MapFormContext);
    return (
      <div data-testid="create-scenario-form">
        <button type="button" onClick={() => onFormChange(1)}>
          step-1
        </button>
        <button type="button" onClick={() => onFormChange(2)}>
          step-2
        </button>
        <button
          type="button"
          onClick={() =>
            ctx.setBuildings({
              type: 'FeatureCollection',
              features: [{ type: 'Feature', properties: {}, geometry: null }],
            })
          }
        >
          set-buildings
        </button>
      </div>
    );
  },
}));

describe('CreateScenario', () => {
  beforeEach(() => {
    capturedEditableMapProps = null;
    capturedFormProps = null;
    setLocationMock.mockClear();
    calcBoundsAndCenter.mockClear();
    useCameraForBounds.mockReturnValue({ setLocation: setLocationMock });
  });

  it('derives controller={formIndex !== 2} across steps and flies to buildings when entering step 2', async () => {
    render(<CreateScenario />);

    // Step 0 renders ScenarioList instead of EditableMap
    expect(screen.getByTestId('scenario-list')).toBeInTheDocument();
    expect(capturedFormProps.formIndex).toBe(0);

    // Step 1 renders EditableMap with controller=true
    fireEvent.click(screen.getByRole('button', { name: 'step-1' }));

    await waitFor(() => {
      expect(screen.getByTestId('editable-map')).toBeInTheDocument();
    });
    expect(capturedEditableMapProps.controller).toBe(true);

    // Initialize buildings before entering step 2 so recentering receives real geometry.
    fireEvent.click(screen.getByRole('button', { name: 'set-buildings' }));
    calcBoundsAndCenter.mockClear();
    setLocationMock.mockClear();

    // Step 2 derives controller=false and calls setLocation(calcBoundsAndCenter(buildings))
    fireEvent.click(screen.getByRole('button', { name: 'step-2' }));

    expect(capturedEditableMapProps.controller).toBe(false);
    expect(calcBoundsAndCenter).toHaveBeenCalledTimes(1);
    expect(calcBoundsAndCenter).toHaveBeenCalledWith({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: null }],
    });
    expect(setLocationMock).toHaveBeenCalledTimes(1);
    expect(setLocationMock).toHaveBeenCalledWith({
      boundingbox: [0, 0, 1, 1],
      latitude: 1,
      longitude: 1,
    });

    // Returning to step 1 re-enables controller=true
    fireEvent.click(screen.getByRole('button', { name: 'step-1' }));
    expect(capturedEditableMapProps.controller).toBe(true);
  });

  it('calls the latest setLocation callback when setBuildings is invoked', async () => {
    const nextSetLocation = vi.fn();
    const { rerender } = render(<CreateScenario />);

    // Swap setLocation returned by useCameraForBounds and force a re-render
    useCameraForBounds.mockReturnValue({ setLocation: nextSetLocation });
    rerender(<CreateScenario />);

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'set-buildings' }));
    });

    expect(nextSetLocation).toHaveBeenCalledWith({
      boundingbox: [0, 0, 1, 1],
      latitude: 1,
      longitude: 1,
    });
    expect(setLocationMock).not.toHaveBeenCalled();
  });
});
