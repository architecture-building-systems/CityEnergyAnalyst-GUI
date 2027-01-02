import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import BuildingLifecycleCard from './BuildingLifecycleCard';

vi.mock('components/InfoTooltip', () => ({
  default: () => null,
}));

describe('BuildingLifecycleCard', () => {
  it('renders unified timeline scale across multiple pathways with Constructed, Demolished, Rebuilt(1), gap, and ongoing', () => {
    const pathways = [
      {
        pathway_name: 'BAU',
        intervals: [
          { start: 2020, end: 2030 },
          { start: 2035, end: null },
        ],
      },
      {
        pathway_name: 'Retrofit',
        intervals: [{ start: 2025, end: 2045 }],
      },
    ];

    render(<BuildingLifecycleCard buildingName="B001" pathways={pathways} />);

    expect(screen.getByText('B001')).toBeInTheDocument();
    expect(screen.getByText('BAU')).toBeInTheDocument();
    expect(screen.getByText('Retrofit')).toBeInTheDocument();
    expect(screen.getAllByText('Constructed')).toHaveLength(2);
    expect(screen.getAllByText('Demolished')).toHaveLength(2);
    expect(screen.getByText('Rebuilt(1)')).toBeInTheDocument();
    expect(screen.getByText('gap')).toBeInTheDocument();
    expect(screen.getByText('ongoing')).toBeInTheDocument();
    expect(screen.getByText('Y_2020')).toBeInTheDocument();
    expect(screen.getByText('Y_2045')).toBeInTheDocument();
  });

  it('returns null when pathways are empty or have no events and fixedStartYear is null', () => {
    const { container: emptyContainer } = render(
      <BuildingLifecycleCard buildingName="B001" pathways={[]} />,
    );
    expect(emptyContainer).toBeEmptyDOMElement();

    const { container: noEventsContainer } = render(
      <BuildingLifecycleCard
        buildingName="B001"
        pathways={[{ pathway_name: 'Empty', intervals: [] }]}
      />,
    );
    expect(noEventsContainer).toBeEmptyDOMElement();
  });

  it('respects fixedStartYear and fixedEndYear even when intervals are empty', () => {
    render(
      <BuildingLifecycleCard
        buildingName="B002"
        pathways={[{ pathway_name: 'Empty', intervals: [] }]}
        fixedStartYear={2000}
        fixedEndYear={2050}
      />,
    );

    expect(screen.getByText('B002')).toBeInTheDocument();
    expect(screen.getByText('Empty')).toBeInTheDocument();
    expect(screen.getByText('2000')).toBeInTheDocument();
    expect(screen.getByText('2050')).toBeInTheDocument();
  });
});
