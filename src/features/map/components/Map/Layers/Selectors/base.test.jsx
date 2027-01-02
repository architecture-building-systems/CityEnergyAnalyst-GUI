import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useMapStore } from 'features/map/stores/mapStore';

import ParameterSelectors from './base';

vi.mock('./Choice', () => ({
  default: ({ parameterName, label }) => (
    <div data-testid={`choice-${parameterName}`}>{label ?? parameterName}</div>
  ),
}));

vi.mock('./TimeSeries', () => ({
  default: ({ parameterName }) => (
    <div data-testid={`timeseries-${parameterName}`} />
  ),
}));

vi.mock('./Threshold', () => ({
  default: ({ parameterName }) => (
    <div data-testid={`threshold-${parameterName}`} />
  ),
}));

vi.mock('./Slider', () => ({
  default: ({ parameterName }) => (
    <div data-testid={`slider-${parameterName}`} />
  ),
}));

vi.mock('./Input', () => ({
  InputSelector: ({ parameterName }) => (
    <div data-testid={`input-${parameterName}`} />
  ),
  InputNumberSelector: ({ parameterName }) => (
    <div data-testid={`input-number-${parameterName}`} />
  ),
}));

const LAYERS = [
  {
    name: 'lca-layer',
    parameters: {
      whatif_name: {
        selector: 'choice',
        label: 'What-if',
        default: null,
      },
      emission_type: {
        selector: 'choice',
        label: 'Emission',
        default: null,
      },
      year: {
        selector: 'slider',
        label: 'Year',
        range: [2020, 2050],
        default: 2020,
      },
      scale: {
        selector: 'input',
        type: 'number',
        filter: 'scale',
        default: 2,
      },
      opacity: {
        selector: 'input',
        type: 'number',
        filter: 'opacity',
        default: 0.5,
      },
      nullable_filter: {
        selector: 'input',
        type: 'number',
        filter: 'nullable_filter',
        default: null,
      },
    },
  },
];

const initialMapState = useMapStore.getInitialState();

describe('ParameterSelectors', () => {
  beforeEach(() => {
    useMapStore.setState(initialMapState, true);
  });

  it('filters choice selectors reactively when allowParamKeys changes (array and predicate)', () => {
    const { rerender } = render(
      <ParameterSelectors
        layers={LAYERS}
        parameterValues={{}}
        allowParamKeys={['whatif_name']}
      />,
    );

    expect(screen.getByTestId('choice-whatif_name')).toBeInTheDocument();
    expect(
      screen.queryByTestId('choice-emission_type'),
    ).not.toBeInTheDocument();
    // Non-choice selectors always render
    expect(screen.getByTestId('slider-year')).toBeInTheDocument();

    // Update allowParamKeys array
    rerender(
      <ParameterSelectors
        layers={LAYERS}
        parameterValues={{}}
        allowParamKeys={['emission_type']}
      />,
    );

    expect(screen.queryByTestId('choice-whatif_name')).not.toBeInTheDocument();
    expect(screen.getByTestId('choice-emission_type')).toBeInTheDocument();

    // Update to predicate function
    rerender(
      <ParameterSelectors
        layers={LAYERS}
        parameterValues={{}}
        allowParamKeys={(key) => key.startsWith('whatif')}
      />,
    );

    expect(screen.getByTestId('choice-whatif_name')).toBeInTheDocument();
    expect(
      screen.queryByTestId('choice-emission_type'),
    ).not.toBeInTheDocument();
  });

  it('seeds default filters when unset without overwriting falsy values (0) or seeding null defaults', () => {
    useMapStore.setState({
      filters: { opacity: 0 },
    });

    render(<ParameterSelectors layers={LAYERS} parameterValues={{}} />);

    const { filters } = useMapStore.getState();
    // scale was unset and had default 2 -> seeded
    expect(filters.scale).toBe(2);
    // opacity was 0 (falsy, non-null) -> preserved
    expect(filters.opacity).toBe(0);
    // nullable_filter had default: null -> not seeded
    expect(filters.nullable_filter).toBeUndefined();
  });
});
