import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { EXAMPLE_CITIES } from 'features/scenario/constants';

import LocationSearchBar from './LocationSearchBar';

vi.mock('features/map/hooks', () => ({
  useGeocodeLocation: () => ({
    locationAddress: null,
    searchAddress: vi.fn(),
    loading: false,
  }),
}));

describe('LocationSearchBar', () => {
  it('keeps the sampled example city placeholder stable across re-renders', () => {
    const { rerender } = render(
      <LocationSearchBar onLocationResult={vi.fn()} />,
    );

    const input = screen.getByRole('searchbox');
    const initialPlaceholder = input.getAttribute('placeholder');

    const matchesExample = EXAMPLE_CITIES.some((city) =>
      initialPlaceholder.includes(city),
    );
    expect(matchesExample).toBe(true);

    rerender(<LocationSearchBar onLocationResult={vi.fn()} />);
    rerender(<LocationSearchBar onLocationResult={vi.fn()} />);

    expect(screen.getByRole('searchbox').getAttribute('placeholder')).toBe(
      initialPlaceholder,
    );
  });
});
