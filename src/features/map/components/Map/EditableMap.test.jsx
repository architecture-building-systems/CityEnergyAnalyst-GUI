import { forwardRef, useEffect, useImperativeHandle } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DRAW_MODES } from 'features/map/constants';
import { EMPTY_FEATURE } from '../../utils';

import EditableMap from './EditableMap';

const deleteAllMock = vi.fn();
const changeModeMock = vi.fn();
const getAllMock = vi.fn(() => ({ features: [{ id: 'poly-1' }] }));

let fetchBuildingsMock = vi.fn();

vi.mock('react-map-gl/maplibre', () => ({
  Map: ({ children, onLoad }) => {
    useEffect(() => {
      onLoad?.({ target: { dragRotate: { disable: vi.fn() } } });
    }, [onLoad]);
    return <div data-testid="maplibre-map">{children}</div>;
  },
  useControl: () => ({ setProps: vi.fn() }),
}));

vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));
vi.mock('@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css', () => ({}));

vi.mock('@deck.gl/mapbox', () => ({
  MapboxOverlay: vi.fn(),
}));

vi.mock('deck.gl', () => ({
  GeoJsonLayer: vi.fn(),
}));

vi.mock('./LocationSearchBar', () => ({
  default: () => <div data-testid="location-search-bar" />,
}));

vi.mock('./DrawControl', () => ({
  default: forwardRef(function MockDrawControl(props, ref) {
    useImperativeHandle(ref, () => ({
      deleteAll: deleteAllMock,
      changeMode: changeModeMock,
      getAll: getAllMock,
    }));
    return (
      <div data-testid="draw-control">
        <button
          type="button"
          onClick={() => props.onModeChange({ mode: DRAW_MODES.edit })}
        >
          enter-edit
        </button>
        <button
          type="button"
          onClick={() => props.onModeChange({ mode: DRAW_MODES.view })}
        >
          enter-view
        </button>
      </div>
    );
  }),
}));

vi.mock('features/map/hooks', () => ({
  useCameraForBounds: () => ({ setLocation: vi.fn() }),
  useFetchBuildings: () => ({
    fetchBuildings: fetchBuildingsMock,
    fetching: false,
    error: null,
  }),
}));

const SAMPLE_POLYGON = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [0, 1],
            [1, 1],
            [0, 0],
          ],
        ],
      },
      properties: {},
    },
  ],
};

describe('EditableMap', () => {
  beforeEach(() => {
    deleteAllMock.mockClear();
    changeModeMock.mockClear();
    getAllMock.mockClear();
    fetchBuildingsMock = vi.fn();
  });

  it('clears polygon, clears fetched buildings, and calls drawRef.current.deleteAll() on delete, using latest callbacks', () => {
    const onPolygonChange1 = vi.fn();
    const onFetchedBuildings1 = vi.fn();
    const onPolygonChange2 = vi.fn();
    const onFetchedBuildings2 = vi.fn();

    const { rerender } = render(
      <EditableMap
        drawingMode
        initialValues={{ polygon: SAMPLE_POLYGON }}
        onPolygonChange={onPolygonChange1}
        onFetchedBuildings={onFetchedBuildings1}
      />,
    );

    // Rerender with updated callbacks to verify handleDrawDelete updates deps
    rerender(
      <EditableMap
        drawingMode
        initialValues={{ polygon: SAMPLE_POLYGON }}
        onPolygonChange={onPolygonChange2}
        onFetchedBuildings={onFetchedBuildings2}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(onPolygonChange1).not.toHaveBeenCalled();
    expect(onFetchedBuildings1).not.toHaveBeenCalled();
    expect(onPolygonChange2).toHaveBeenCalledWith(EMPTY_FEATURE);
    expect(onFetchedBuildings2).toHaveBeenCalledWith(EMPTY_FEATURE);
    expect(deleteAllMock).toHaveBeenCalledTimes(1);
  });

  it('fetches buildings with current polygon when transitioning from edit mode back to view mode', () => {
    render(
      <EditableMap
        drawingMode
        initialValues={{
          polygon: SAMPLE_POLYGON,
          fetchedBuildings: SAMPLE_POLYGON,
        }}
      />,
    );

    fetchBuildingsMock.mockClear();

    // Simulate DrawControl entering edit mode then returning to view mode
    fireEvent.click(screen.getByRole('button', { name: 'enter-edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'enter-view' }));

    expect(fetchBuildingsMock).toHaveBeenCalledWith(SAMPLE_POLYGON);
  });
});
