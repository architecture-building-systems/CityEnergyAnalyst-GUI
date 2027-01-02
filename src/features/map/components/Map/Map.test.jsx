import { act, render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { COLOR_MODES, useMapStore } from 'features/map/stores/mapStore';
import { MapColumnContext } from 'features/canvas/components/mapInstance';

import DeckGLMap from './Map';

let latestDeckGLProps = null;

vi.mock('@deck.gl/react', () => ({
  DeckGL: (props) => {
    latestDeckGLProps = props;
    return <div data-testid="deckgl" />;
  },
}));

vi.mock('react-map-gl/maplibre', () => ({
  Map: () => <div data-testid="maplibre-map" />,
}));

vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));
vi.mock('maplibre-gl', () => ({
  AttributionControl: vi.fn(),
}));

vi.mock('features/map/hooks', () => ({
  useCameraFitBounds: vi.fn(),
}));

vi.mock('features/input-editor/stores/inputEditorStore', () => ({
  useSelected: () => [],
  useSetSelectedFromMap: () => vi.fn(),
}));

vi.mock('stores/buildingSelectionStore', () => {
  const hook = (selector) => selector({ active: false, selectedBuildings: [] });
  hook.getState = () => ({ active: false, toggleBuilding: vi.fn() });
  return { default: hook };
});

vi.mock('./MapTooltip', () => ({
  default: () => null,
}));

vi.mock('features/project/components/Cards/MapLayersCard/store', () => ({
  useMapCategoryStore: (selector) => selector({ active: null }),
  useMapLayerCategories: () => ({ categories: [] }),
}));

const SAMPLE_DATA = {
  zone: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          name: 'B001',
          const_type: 'T1',
          use_1: 'MULTI_RES',
          use_1_r: 1.0,
          height_ag: 10,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [8.54, 47.37],
              [8.541, 47.37],
              [8.541, 47.371],
              [8.54, 47.371],
              [8.54, 47.37],
            ],
          ],
        },
      },
    ],
  },
};

const COLORS = {
  disconnected: [100, 100, 100, 255],
  surroundings: [200, 200, 200, 255],
};

const initialMapState = useMapStore.getInitialState();

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
};

describe('DeckGLMap', () => {
  beforeEach(() => {
    latestDeckGLProps = null;
    useMapStore.setState(initialMapState, true);
    useMapStore.setState({
      visibility: { zone: true },
      colorMode: COLOR_MODES.DEFAULT,
      constructionColorMap: { T1: [10, 20, 30, 255] },
      useTypeColorMap: { MULTI_RES: [40, 50, 60, 255] },
    });
  });

  const getZoneLayer = () =>
    latestDeckGLProps?.layers?.find((l) => l?.id === 'zone');

  it('recomputes dataLayers when colorMode, constructionColorMap, or useTypeColorMap changes', () => {
    const Wrapper = createWrapper();
    render(<DeckGLMap data={SAMPLE_DATA} colors={COLORS} />, {
      wrapper: Wrapper,
    });

    const initialZone = getZoneLayer();
    expect(initialZone).toBeDefined();
    expect(initialZone.props.updateTriggers.getFillColor[1]).toBe(
      COLOR_MODES.DEFAULT,
    );

    // Change colorMode to CONSTRUCTION_STANDARD
    act(() => {
      useMapStore.getState().setColorMode(COLOR_MODES.CONSTRUCTION_STANDARD);
    });
    const afterModeZone = getZoneLayer();
    expect(afterModeZone).not.toBe(initialZone);
    expect(afterModeZone.props.updateTriggers.getFillColor[1]).toBe(
      COLOR_MODES.CONSTRUCTION_STANDARD,
    );

    // Change constructionColorMap
    const nextConstMap = { T1: [99, 88, 77, 255] };
    act(() => {
      useMapStore.getState().setConstructionColorMap(nextConstMap);
    });
    const afterConstZone = getZoneLayer();
    expect(afterConstZone).not.toBe(afterModeZone);
    expect(afterConstZone.props.updateTriggers.getFillColor[2]).toEqual(
      nextConstMap,
    );

    // Change colorMode to USE_TYPE and update useTypeColorMap
    const nextUseMap = { MULTI_RES: [11, 22, 33, 255] };
    act(() => {
      useMapStore.getState().setColorMode(COLOR_MODES.USE_TYPE);
      useMapStore.getState().setUseTypeColorMap(nextUseMap);
    });
    const afterUseZone = getZoneLayer();
    expect(afterUseZone).not.toBe(afterConstZone);
    expect(afterUseZone.props.updateTriggers.getFillColor[1]).toBe(
      COLOR_MODES.USE_TYPE,
    );
    expect(afterUseZone.props.updateTriggers.getFillColor[3]).toEqual(
      nextUseMap,
    );
  });

  it('overrides latitude/longitude from MapColumnContext center while preserving other viewState fields', () => {
    useMapStore.setState({
      viewState: {
        latitude: 1.3,
        longitude: 103.8,
        zoom: 15,
        pitch: 30,
        bearing: 10,
      },
    });

    const columnCtx = {
      center: { latitude: 47.37, longitude: 8.54 },
      setCenter: vi.fn(),
    };

    const Wrapper = createWrapper();
    const { rerender } = render(
      <Wrapper>
        <MapColumnContext.Provider value={columnCtx}>
          <DeckGLMap data={SAMPLE_DATA} colors={COLORS} />
        </MapColumnContext.Provider>
      </Wrapper>,
    );

    expect(latestDeckGLProps.viewState).toEqual({
      latitude: 47.37,
      longitude: 8.54,
      zoom: 15,
      pitch: 30,
      bearing: 10,
    });

    rerender(
      <Wrapper>
        <MapColumnContext.Provider
          value={{
            center: { latitude: 48.0, longitude: 9.0 },
            setCenter: columnCtx.setCenter,
          }}
        >
          <DeckGLMap data={SAMPLE_DATA} colors={COLORS} />
        </MapColumnContext.Provider>
      </Wrapper>,
    );

    expect(latestDeckGLProps.viewState.latitude).toBe(48.0);
    expect(latestDeckGLProps.viewState.longitude).toBe(9.0);
  });
});
