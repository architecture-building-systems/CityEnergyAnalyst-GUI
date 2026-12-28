import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { DeckGL } from '@deck.gl/react';
import {
  GeoJsonLayer,
  IconLayer,
  PointCloudLayer,
  PolygonLayer,
  TextLayer,
} from '@deck.gl/layers';
import { DataFilterExtension, PathStyleExtension } from '@deck.gl/extensions';

import positron from 'constants/mapStyles/positron.json';
import no_label from 'constants/mapStyles/positron_nolabel.json';
// eslint-disable-next-line import/no-unresolved
import triangleFillIcon from 'assets/icons/triangle-fill.svg?url';

import * as turf from '@turf/turf';
import './Map.css';

import { Map } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import { COORDINATE_SYSTEM, HexagonLayer, ColumnLayer } from 'deck.gl';
import { useMapStore, COLOR_MODES } from 'features/map/stores/mapStore';
import {
  MapColumnContext,
  useScopedCameraOptions,
  useScopedColorMode,
  useScopedExtruded,
  useScopedFilters,
  useScopedMapLabels,
  useScopedMapLayers,
  useScopedRange,
  useScopedResetCameraOptions,
  useScopedSelectedCategoryInfo,
  useScopedSetCameraOptions,
  useScopedSetExtruded,
  useScopedSetViewState,
  useScopedViewState,
  useScopedVisibility,
} from 'features/canvas/components/mapInstance';
import { useCameraFitBounds } from 'features/map/hooks';

import {
  DEMAND,
  SOLAR_IRRADIATION,
  RENEWABLE_ENERGY_POTENTIALS,
  THERMAL_NETWORK,
  EMISSIONS_EMBODIED,
  EMISSIONS_OPERATIONAL,
  ANTHROPOGENIC_HEAT,
  FINAL_ENERGY,
  DEFAULT_LEGEND_COLOUR_ARRAY,
  DEFAULT_LEGEND_POINTS,
} from 'features/map/constants';
import Gradient from 'javascript-color-gradient';
import { hexToRgb } from 'features/map/utils';
import {
  getBuildingColorByStandard,
  getBuildingColorByUseType,
} from 'features/map/utils/constructionColors';

import { INDEX_COLUMN } from 'features/input-editor/constants';
import {
  useSelected,
  useSetSelectedFromMap,
} from 'features/input-editor/stores/inputEditorStore';
import useBuildingSelectionStore from 'stores/buildingSelectionStore';
import { AttributionControl } from 'maplibre-gl';
import MapTooltip from './MapTooltip';
import {
  voidDeckHeight,
  enclosedFloorsAg,
} from 'features/map/utils/voidDeck';

const useMapAttribution = (mapRef) => {
  // Effect to handle map attribution
  useEffect(() => {
    if (mapRef.current) {
      const map = mapRef.current.getMap();

      // Check if AttributionControl already exists
      const hasAttributionControl = map._controls.some(
        (control) => control instanceof AttributionControl,
      );

      // Only add if it doesn't exist
      if (!hasAttributionControl) {
        map.addControl(new AttributionControl(), 'top-right');
      }
    }
  }, [mapRef]);
};

const useMapStyle = () => {
  const showMapStyleLabels = useScopedMapLabels();

  return showMapStyleLabels ? positron : no_label;
};

const getLayerColours = (layer) => {
  const colours = layer?.properties?.['colours'];
  const colourArray = colours?.colour_array ?? DEFAULT_LEGEND_COLOUR_ARRAY;
  const points = colours?.points ?? DEFAULT_LEGEND_POINTS;

  const gradientArray = new Gradient()
    .setColorGradient(...colourArray)
    .setMidpoint(points)
    .getColors();

  const rgbGradientArray = gradientArray.map((hex) => hexToRgb(hex));

  return rgbGradientArray;
};

// Utility function to get min/max range of a property from GeoJSON features
const getPropertyRange = (features, propertyName) => {
  if (!features || features.length === 0) return { min: 0, max: 1 };

  const values = features
    .map((f) => f.properties?.[propertyName])
    .filter((val) => val != null && !isNaN(val));

  if (values.length === 0) return { min: 0, max: 1 };

  return {
    min: Math.min(...values),
    max: Math.max(...values),
  };
};

// Normalize value to range with minimum width
const normalizeLineWidth = (value, min, max, minWidth = 1, maxWidth = 10) => {
  if (min === max) return minWidth;
  return minWidth + ((value - min) / (max - min)) * (maxWidth - minWidth);
};

const useMapLayers = (onHover = () => {}) => {
  const mapLayers = useScopedMapLayers();
  const selectedMapCategory = useScopedSelectedCategoryInfo();
  const categoryLayers = selectedMapCategory?.layers;

  const range = useScopedRange();
  const filters = useScopedFilters();
  const radius = filters?.radius ?? 10;
  const scale = filters?.scale ?? 1;

  const layers = () => {
    let _layers = [];

    // Return early if no layers are selected
    if (!categoryLayers || mapLayers === null) return _layers;

    categoryLayers.forEach((layer) => {
      const { name } = layer;

      const rgbGradientArray = getLayerColours(mapLayers?.[name]);
      const getColor = (value, minParam, maxParam) => {
        const range = maxParam - minParam;
        const scale = range == 0 ? 0 : (value - minParam) / range;
        const colorIndex = Math.min(
          Math.floor(scale * (rgbGradientArray.length - 1)),
          rgbGradientArray.length - 1,
        );

        const hex = rgbGradientArray?.[colorIndex];
        return hex;
      };

      if (name == SOLAR_IRRADIATION && mapLayers?.[name]) {
        const minParam = range[0];
        const maxParam = range[1];

        const threshold = filters?.['range'];

        _layers.push(
          new PointCloudLayer({
            id: 'PointCloudLayer',
            data: mapLayers[name].data,
            material: {
              ambient: 0.65,
              specularColor: [0, 0, 0],
            },

            getColor: (d) => getColor(d.value, minParam, maxParam),
            getPosition: (d) => d.position,
            pointSize: 1,
            sizeUnits: 'meters',

            coordinateSystem: COORDINATE_SYSTEM.LNGLAT,
            pickable: true,

            getFilterValue: (d) => d.value,
            filterRange: threshold,
            extensions: [new DataFilterExtension({ filterSize: 1 })],

            updateTriggers: {
              getColor: [range],
            },
          }),
        );
      }

      if (name == THERMAL_NETWORK && mapLayers?.[name]) {
        const colours = mapLayers[name].properties?.colours ?? {};

        const edgeColour = hexToRgb(colours?.edges) ?? [255, 255, 255];

        // Get min/max range for peak_mass_flow property.
        // For multi-phase plans, the backend pre-computes a global range across
        // all phases so all phase views share the same scaling factor.
        const edgesData = mapLayers[name]?.edges;
        const globalRange = mapLayers[name]?.properties?.peak_mass_flow_range;
        const { min, max } = globalRange
          ? { min: globalRange.min, max: globalRange.max }
          : getPropertyRange(
              edgesData?.features || edgesData,
              'peak_mass_flow',
            );

        const nodeFillColor = (type) => {
          if (type === 'NONE') {
            return edgeColour;
          } else if (type === 'CONSUMER') {
            return hexToRgb(colours?.nodes?.consumer) ?? [255, 255, 255];
          } else if (type?.startsWith('PLANT')) {
            return hexToRgb(colours?.nodes?.plant) ?? [255, 255, 255];
          }
        };

        const nodeLineColor = (type) => {
          if (type?.startsWith('PLANT')) {
            return [255, 255, 255];
          } else {
            return edgeColour;
          }
        };

        const nodeRadius = (type) => {
          if (type === 'NONE') {
            return 1;
          } else if (type === 'CONSUMER') {
            return 3;
          } else if (type?.startsWith('PLANT')) {
            return 5;
          }
        };

        _layers.push(
          new GeoJsonLayer({
            id: `${name}-edges`,
            data: mapLayers[name]?.edges,
            getLineWidth: (f) =>
              normalizeLineWidth(
                f.properties?.['peak_mass_flow'] ?? 0,
                min,
                max,
                1,
                7 * scale,
              ),
            getLineColor: edgeColour,
            getDashArray: (f) =>
              f.properties?.['peak_mass_flow'] != null ? [0, 0] : [8, 4],
            dashJustified: true,
            dashGapPickable: true,
            extensions: [new PathStyleExtension({ dash: true })],
            updateTriggers: {
              getLineWidth: [scale, min, max],
            },
            onHover: onHover,
            pickable: true,
            autoHighlight: true,
            highlightColor: [...edgeColour.map((c) => c * 1.5)],

            parameters: { depthTest: false },
          }),
        );

        // Partition nodes by type
        const nodesData = mapLayers[name]?.nodes;
        const { plantNodes, consumerNodes, noneNodes } = (
          nodesData?.features ?? []
        ).reduce(
          (acc, feature) => {
            const type = feature.properties['type'];
            if (type?.startsWith('PLANT')) {
              acc.plantNodes.push(feature);
            } else if (type === 'CONSUMER') {
              acc.consumerNodes.push(feature);
            } else {
              acc.noneNodes.push(feature);
            }
            return acc;
          },
          { plantNodes: [], consumerNodes: [], noneNodes: [] },
        );

        // Add GeoJsonLayer for NONE nodes - rendered first (bottom layer)
        if (noneNodes.length > 0) {
          _layers.push(
            new GeoJsonLayer({
              id: `${name}-none-nodes`,
              data: {
                type: 'FeatureCollection',
                features: noneNodes,
              },
              getFillColor: (f) => nodeFillColor(f.properties['type']),
              getPointRadius: (f) => nodeRadius(f.properties['type']),
              getLineColor: (f) => nodeLineColor(f.properties['type']),
              getLineWidth: 1,
              updateTriggers: {
                getPointRadius: [scale],
              },
              onHover: onHover,
              pickable: true,
              parameters: { depthTest: false },
            }),
          );
        }

        // Add GeoJsonLayer for CONSUMER nodes - rendered second (above NONE nodes)
        if (consumerNodes.length > 0) {
          _layers.push(
            new GeoJsonLayer({
              id: `${name}-consumer-nodes`,
              data: {
                type: 'FeatureCollection',
                features: consumerNodes,
              },
              getFillColor: (f) => nodeFillColor(f.properties['type']),
              getPointRadius: (f) => nodeRadius(f.properties['type']),
              getLineColor: (f) => nodeLineColor(f.properties['type']),
              getLineWidth: 1,
              updateTriggers: {
                getPointRadius: [scale],
              },
              onHover: onHover,
              pickable: true,
              parameters: { depthTest: false },
            }),
          );
        }

        // Add IconLayer for plant nodes with triangle icon
        // Rendered after other nodes to appear on top
        if (plantNodes.length > 0) {
          _layers.push(
            new IconLayer({
              id: `${name}-plant-nodes`,
              data: plantNodes,
              getIcon: () => ({
                url: triangleFillIcon,
                width: 64,
                height: 64,
                anchorY: 32,
              }),
              getPosition: (f) => {
                const coords = f.geometry.coordinates;
                // Add z-elevation of 3 meters to lift icon above the map
                return [coords[0], coords[1], 3];
              },
              getSize: 10 * scale,
              sizeUnits: 'meters',
              sizeMinPixels: 20,
              billboard: true,
              onHover: onHover,
              pickable: true,
              updateTriggers: {
                getSize: [scale],
              },
              parameters: { depthTest: false },
            }),
          );
        }
      }

      if (
        [
          EMISSIONS_EMBODIED,
          EMISSIONS_OPERATIONAL,
          ANTHROPOGENIC_HEAT,
          FINAL_ENERGY,
          DEMAND,
          RENEWABLE_ENERGY_POTENTIALS,
        ].includes(name) &&
        mapLayers?.[name]
      ) {
        const layerData = mapLayers[name];
        const isStacked = layerData?.properties?.stacked === true;

        if (
          isStacked &&
          (name === EMISSIONS_EMBODIED ||
            name === EMISSIONS_OPERATIONAL ||
            name === FINAL_ENERGY ||
            name === DEMAND ||
            name === RENEWABLE_ENERGY_POTENTIALS)
        ) {
          // Multi-category lifecycle emissions / energy-by-carrier:
          // one ColumnLayer per category with a pre-computed stack base
          // encoded into position.z so segments visually sit on top of
          // each other.
          //
          // ColumnLayer does NOT normalise elevation the way HexagonLayer
          // does (HexagonLayer uses elevationDomain + elevationRange [0,1000]
          // by default). Raw values may be in the millions, so without
          // normalisation the columns end up kilometres tall. We normalise
          // each value to a 0..1000 unit range relative to the largest stack
          // total in the layer, then apply `elevationScale` on top — this
          // gives the stacked columns the same visual scale as HexagonLayer.
          const categories = layerData?.properties?.categories ?? [];
          const entities = layerData?.data ?? [];
          const stackMax =
            layerData?.properties?.range?.period?.max ||
            layerData?.properties?.range?.total?.max ||
            0;
          const ELEVATION_UNITS = 1000;
          const normalize = (v) =>
            stackMax > 0 ? (v / stackMax) * ELEVATION_UNITS : 0;
          let layerLabelBase;
          if (name === FINAL_ENERGY) {
            layerLabelBase = 'Energy by Carrier';
          } else if (name === EMISSIONS_OPERATIONAL) {
            layerLabelBase = 'Operational Emissions';
          } else if (name === DEMAND) {
            layerLabelBase = 'End-use Demand';
          } else if (name === RENEWABLE_ENERGY_POTENTIALS) {
            layerLabelBase = 'Renewable Energy Potentials';
          } else {
            layerLabelBase = 'Lifecycle Emissions';
          }
          const unitLabel =
            name === FINAL_ENERGY ||
            name === DEMAND ||
            name === RENEWABLE_ENERGY_POTENTIALS
              ? 'kWh'
              : 'kgCO₂e';

          categories.forEach((cat, catIdx) => {
            const catData = entities
              .map((entity) => {
                const values = entity?.values ?? {};
                const value = values[cat.name] || 0;
                if (value <= 0) return null;
                let baseRaw = 0;
                for (let i = 0; i < catIdx; i += 1) {
                  baseRaw += Math.max(values[categories[i].name] || 0, 0);
                }
                // `position.z` is absolute metres (NOT multiplied by
                // elevationScale by the layer), so we apply `scale` here to
                // keep the stack seams aligned with the column tops below.
                return {
                  name: entity.name,
                  position: [
                    entity.position[0],
                    entity.position[1],
                    normalize(baseRaw) * scale,
                  ],
                  value: normalize(value),
                  // Raw data used by the tooltip.
                  category: cat.name,
                  rawValue: value,
                  rawValues: values,
                  categories,
                  layerLabel: layerLabelBase,
                  unitLabel,
                };
              })
              .filter((d) => d !== null);

            if (!catData.length) return;

            _layers.push(
              new ColumnLayer({
                id: `${name}-${cat.name}-col`,
                data: catData,
                diskResolution: 12,
                extruded: true,
                pickable: true,
                onHover: onHover,
                getPosition: (d) => d.position,
                getElevation: (d) => d.value,
                getFillColor: cat.rgb ?? [128, 128, 128],
                elevationScale: scale,
                radius: radius,
                updateTriggers: {
                  getPosition: [scale, stackMax],
                  getElevation: [stackMax],
                  elevationScale: [scale],
                },
              }),
            );
          });
        } else {
          _layers.push(
            new HexagonLayer({
              id: `${name}-hex`,
              data: layerData.data,

              extruded: true,
              pickable: true,
              onHover: onHover,
              getPosition: (d) => d.position,
              getColorWeight: (d) => d.value,
              getElevationWeight: (d) => d.value,
              colorRange: rgbGradientArray,
              elevationScale: scale,
              radius: radius,
              elevationDomain: [range?.[0] ?? 0, range?.[1] ?? 0],
              updateTriggers: {
                getColor: [range],
                elevationScale: [scale],
              },
            }),
          );
        }
      }
    });

    return _layers;
  };

  return layers();
};

const CAMERA_CONTROLLER = { inertia: true };
const NO_EXTRA_LAYERS = [];

/**
 * DeckGL map.
 *
 * `interactive` (default: true) — set to false to mount the map in a
 * read-only context (e.g. the canvas comparison view). When false,
 * building clicks no longer mutate `inputEditorStore`/
 * `buildingSelectionStore`, and tooltip info-panels still work
 * (hover is non-destructive). Everything else — camera controls,
 * map style, colour modes — still responds normally.
 *
 * `cameraLocked` (default: false) — the user can't pan, zoom or rotate
 * the map (e.g. a canvas in snapshot mode). The camera can still be
 * set programmatically, and hover tooltips still work.
 *
 * `extraLayers` (default: none) — deck.gl layers the caller draws on top of
 * the buildings and map layers (e.g. the canvas thermal network overlay).
 */
const DeckGLMap = ({
  data,
  colors,
  interactive = true,
  showBasemap = true,
  cameraLocked = false,
  extraLayers = NO_EXTRA_LAYERS,
}) => {
  const mapRef = useRef();
  const firstPitch = useRef(false);

  const [selectedLayer, setSelectedLayer] = useState();
  const [tooltipInfo, setTooltipInfo] = useState(null);

  const selected = useSelected();
  const setSelected = useSetSelectedFromMap();

  const buildingSelectionActive = useBuildingSelectionStore(
    (state) => state.active,
  );
  const buildingSelectionBuildings = useBuildingSelectionStore(
    (state) => state.selectedBuildings,
  );
  const buildingSelectionLayer = useBuildingSelectionStore(
    (state) => state.layer,
  );

  const baseViewState = useScopedViewState();
  const setBaseViewState = useScopedSetViewState();
  // When a `MapColumnContext` is in scope (compare-mode columns
  // each provide their own), override the singleton's lat/lng with
  // the column's local centre so cross-geography compares can show
  // both cities at once. Pan deltas route to `column.setCenter`
  // instead of the singleton — zoom / bearing / pitch still flow
  // through `setBaseViewState` so the angle stays in sync across
  // columns.
  const column = useContext(MapColumnContext);
  const viewState = useMemo(() => {
    if (!column?.center) return baseViewState;
    return {
      ...baseViewState,
      latitude: column.center.latitude,
      longitude: column.center.longitude,
    };
  }, [baseViewState, column?.center]);
  // Mirror the live `column` and `viewState` values onto refs so
  // `setViewState` can read them without listing them in its deps.
  // Listing `viewState` made `setViewState` recreate on every
  // animation frame, which recreated `_onViewStateChange`, which
  // re-bound DeckGL's view-state handler, which re-fired
  // onViewStateChange — a max-update-depth loop on lock-toggle
  // when FlyToInterpolator was animating the title map's camera.
  const columnRef = useRef(column);
  const viewStateRef = useRef(viewState);
  useEffect(() => {
    columnRef.current = column;
    viewStateRef.current = viewState;
  });
  const setViewState = useCallback(
    (next) => {
      const resolved =
        typeof next === 'function' ? next(viewStateRef.current) : next;
      const col = columnRef.current;
      if (col?.setCenter) {
        col.setCenter({
          latitude: resolved.latitude,
          longitude: resolved.longitude,
        });
      }
      setBaseViewState(resolved);
    },
    [setBaseViewState],
  );

  const extruded = useScopedExtruded();
  const setExtruded = useScopedSetExtruded();

  const setCameraOptions = useScopedSetCameraOptions();
  const resetCameraOptions = useScopedResetCameraOptions();
  // Inlined `useCameraOptionsCalculated` so the boolean tracks the
  // scoped store rather than the singleton.
  const cameraOptionsCalulated = useScopedCameraOptions() !== null;

  const visibility = useScopedVisibility();

  // Construction standard coloring
  const colorMode = useScopedColorMode();
  // Compare-mode columns publish their own zone-derived colour maps
  // through `MapColumnContext`. Outside any provider (main viewport,
  // launch view) we fall through to the singleton — last-writer-wins
  // is fine when only one map is on screen.
  const singletonConstructionColorMap = useMapStore(
    (state) => state.constructionColorMap,
  );
  const singletonUseTypeColorMap = useMapStore(
    (state) => state.useTypeColorMap,
  );
  const constructionColorMap =
    column?.constructionColorMap ?? singletonConstructionColorMap;
  const useTypeColorMap = column?.useTypeColorMap ?? singletonUseTypeColorMap;
  const stateZoneOverride = useMapStore((state) => state.stateZoneOverride);

  const mapStyle = useMapStyle();
  useMapAttribution(mapRef);

  const buildingColor = useMemo(
    () =>
      buildingColorFunction(
        colors,
        selected,
        colorMode,
        constructionColorMap,
        useTypeColorMap,
        buildingSelectionActive,
        buildingSelectionBuildings,
        buildingSelectionLayer,
      ),
    [
      colors,
      selected,
      colorMode,
      constructionColorMap,
      useTypeColorMap,
      buildingSelectionActive,
      buildingSelectionBuildings,
      buildingSelectionLayer,
    ],
  );

  const updateTooltip = useCallback((feature) => {
    setTooltipInfo(feature.object ? feature : null);
  }, []);

  // Use custom hook to handle camera bounds calculation
  useCameraFitBounds(
    mapRef,
    data,
    setCameraOptions,
    resetCameraOptions,
    cameraOptionsCalulated,
    setViewState,
  );

  const dataLayers = useMemo(() => {
    // When `interactive` is false, building clicks are a no-op —
    // they shouldn't mutate the input-editor selection or building-
    // selection stores (both global singletons that would bleed from
    // a Canvas Builder column into the main viewport).
    const onClick = !interactive
      ? undefined
      : ({ object, layer }, event) => {
          const name = object.properties[INDEX_COLUMN];

          // When building selection mode is active, route clicks to the store.
          // Only buildings on the layer being picked from can be selected.
          const buildingSelection = useBuildingSelectionStore.getState();
          if (buildingSelection.active) {
            if (layer.id === buildingSelection.layer) {
              buildingSelection.toggleBuilding(name);
            }
            return;
          }

          if (layer.id !== selectedLayer) {
            setSelected([name]);
            setSelectedLayer(layer.id);
          } else {
            let index = -1;
            let newSelected = [...selected];
            if (
              (event.srcEvent.ctrlKey && event.leftButton) ||
              (event.srcEvent.metaKey && event.leftButton)
            ) {
              index = newSelected.findIndex((x) => x === name);
              if (index !== -1) {
                newSelected.splice(index, 1);
                setSelected(newSelected);
              } else {
                newSelected.push(name);
                setSelected(newSelected);
              }
            } else {
              if (selected.length === 1 && selected[0] === name) {
                setSelected([]);
              } else {
                setSelected([name]);
              }
            }
          }
        };

    let _zoneLayers = [];
    let _surroundingLayers = [];
    let _streetLayers = [];
    let _treeLayers = [];
    let _textLayers = [];

    const zoneData = stateZoneOverride ?? data?.zone;
    if (zoneData) {
      _zoneLayers.push(
        new PolygonLayer({
          id: 'zone',
          data: zoneData?.features,
          dataComparator: () => false,
          opacity: 0.8,
          wireframe: true,
          filled: true,
          extruded: extruded,
          visible: visibility.zone,

          material: {
            specularColor: [0, 0, 0],
          },

          getPolygon: calcPolygonWithZ,
          getElevation: (f) => (extruded ? calcPolygonElevation(f) : 0),
          getFillColor: (f) => buildingColor(f, 'zone'),
          updateTriggers: {
            getPolygon: [stateZoneOverride],
            getFillColor: [
              selected,
              colorMode,
              constructionColorMap,
              useTypeColorMap,
              buildingSelectionActive,
              buildingSelectionBuildings,
              buildingSelectionLayer,
              stateZoneOverride,
            ],
          },

          pickable: true,
          autoHighlight: true,
          highlightColor: [255, 255, 0, 128],

          onHover: updateTooltip,
          onClick: onClick,
        }),
      );

      // Add floor lines when extruded
      if (extruded) {
        const floorLinesData = generateFloorLines(zoneData.features);
        _zoneLayers.push(
          new GeoJsonLayer({
            id: 'zone-floor-lines',
            data: floorLinesData,
            visible: visibility.zone,
            pickable: false,
            getLineColor: [80, 80, 80, 180], // Dark gray, semi-transparent
            getLineWidth: 1,
            lineWidthUnits: 'pixels',
          }),
        );
      }

      _textLayers.push(
        new TextLayer({
          id: 'zone-labels',
          data: zoneData?.features,
          visible: visibility.zone_labels ?? true,
          pickable: false,
          getPosition: (f) => {
            const centroid = turf.centroid(f);
            const height = extruded
              ? Number(f.properties?.height_ag ?? 0)
              : // Lift label above void deck if exists when not extruded
                voidDeckHeight(f.properties);
            return [...centroid.geometry.coordinates, height + 3];
          },
          sizeUnits: 'meters',

          getText: (f) => f.properties[INDEX_COLUMN],
          getSize: 4,
          sizeMinPixels: 8,
          updateTriggers: {
            getPosition: [extruded],
          },
        }),
      );
    }
    if (data?.surroundings) {
      _surroundingLayers.push(
        new GeoJsonLayer({
          id: 'surroundings',
          data: data.surroundings,
          // opacity: 0.5,
          wireframe: true,
          filled: true,
          extruded: extruded,
          visible: visibility.surroundings,

          material: {
            specularColor: [0, 0, 0],
          },

          getElevation: (f) => f.properties['height_ag'],
          getFillColor: (f) => buildingColor(f, 'surroundings'),
          updateTriggers: {
            getFillColor: [
              selected,
              buildingSelectionActive,
              buildingSelectionBuildings,
              buildingSelectionLayer,
            ],
          },

          pickable: true,
          autoHighlight: true,
          highlightColor: [255, 255, 0, 128],

          onHover: updateTooltip,
          onClick: onClick,
        }),
      );
    }
    if (data?.streets) {
      _streetLayers.push(
        new GeoJsonLayer({
          id: 'streets',
          data: data.streets,
          getLineColor: [171, 95, 127],
          getLineWidth: 0.5,
          visible: visibility.streets,

          // pickable: true,
          // autoHighlight: true,

          onHover: updateTooltip,
        }),
      );
    }
    if (data?.trees) {
      _treeLayers.push(
        new GeoJsonLayer({
          id: 'trees',
          data: data.trees,
          extruded: extruded,
          visible: visibility.trees,

          getElevation: (f) => f.properties['height_tc'],
          getFillColor: (f) => {
            if (selected.includes(f.properties[INDEX_COLUMN])) {
              return [255, 255, 0, 255];
            }
            if (extruded)
              // Make trees more transparent in 3D due to the stacking of surface colors
              return [100, 225, 55, f.properties['density_la'] ** 1.55 * 255];
            else return [100, 225, 55, f.properties['density_la'] * 255];
          },
          pickable: true,
          getLineWidth: 0.1,

          updateTriggers: {
            getFillColor: [extruded, selected],
          },

          onHover: updateTooltip,
          onClick: onClick,
        }),
      );
    }

    return {
      zoneLayers: _zoneLayers,
      surroundingLayers: _surroundingLayers,
      streetLayers: _streetLayers,
      treeLayers: _treeLayers,
      textLayers: _textLayers,
    };
  }, [
    interactive,
    visibility,
    data,
    selectedLayer,
    selected,
    extruded,
    buildingColor,
    buildingSelectionActive,
    buildingSelectionBuildings,
    buildingSelectionLayer,
    setSelected,
    updateTooltip,
    stateZoneOverride,
  ]);

  const mapLayers = useMapLayers(updateTooltip);

  // This ensures network and other data layers render on top of buildings when extruded
  // Surroundings/trees have to be after Zone and data to ensure they overlap properly
  // Order: streets, zone, surroundings, trees, other map layers, text labels
  const layers = [
    ...dataLayers.streetLayers,
    ...dataLayers.zoneLayers,
    ...mapLayers,
    ...extraLayers,
    ...dataLayers.surroundingLayers,
    ...dataLayers.treeLayers,
    ...dataLayers.textLayers,
  ];

  const onDragStart = useCallback(
    (_, event) => {
      if (!firstPitch.current && event.rightButton) {
        setExtruded(true);
        firstPitch.current = true;
      }
    },
    [setExtruded],
  );

  const _onViewStateChange = useCallback(
    ({ viewState }) => {
      setViewState(viewState);
    },
    [setViewState],
  );

  const onContextMenu = useCallback((e) => {
    e.preventDefault();
  }, []);

  const handlePointerLeave = useCallback(() => {
    setTooltipInfo(null);
  }, [setTooltipInfo]);

  return (
    <div
      onPointerLeave={handlePointerLeave}
      onMouseLeave={handlePointerLeave}
      style={{ position: 'relative', height: '100%', width: '100%' }}
    >
      <DeckGL
        viewState={viewState}
        controller={cameraLocked ? false : CAMERA_CONTROLLER}
        layers={layers}
        onViewStateChange={_onViewStateChange}
        // A first right-drag tilts the map into 3D: camera control too.
        onDragStart={cameraLocked ? undefined : onDragStart}
        onContextMenu={onContextMenu}
      >
        {/* Omitting maplibre halves the tile's WebGL context count
            (deck.gl + maplibre → deck.gl only). Canvas Builder's
            FeatureCardMap uses this to stay under the browser's
            per-tab WebGL ceiling in compare mode. */}
        {showBasemap && (
          <Map
            ref={mapRef}
            mapStyle={mapStyle}
            minZoom={1}
            attributionControl={false}
          />
        )}
      </DeckGL>
      <MapTooltip info={tooltipInfo} />
    </div>
  );
};

const buildingColorFunction =
  (
    colors,
    selected,
    colorMode,
    constructionColorMap,
    useTypeColorMap,
    buildingSelectionActive,
    buildingSelectionBuildings,
    buildingSelectionLayer,
  ) =>
  (feature, layer) => {
    const buildingName = feature?.properties?.[INDEX_COLUMN];

    if (buildingSelectionActive) {
      // Layer-aware: a zone building and a surrounding building can share a name.
      if (
        layer === buildingSelectionLayer &&
        buildingSelectionBuildings.includes(buildingName)
      ) {
        return [46, 134, 193, 220];
      }

      if (layer === 'surroundings') return colors.surroundings;

      return colors.disconnected;
    }

    // Selected buildings are always highlighted yellow
    if (selected.includes(buildingName)) {
      return [255, 255, 0, 255];
    }

    // Surroundings always use default surroundings color
    if (layer === 'surroundings') return colors.surroundings;

    // Check if construction standard coloring is enabled for zone layer
    if (colorMode === COLOR_MODES.CONSTRUCTION_STANDARD && layer === 'zone') {
      const constType = feature?.properties?.const_type;
      return getBuildingColorByStandard(constType, constructionColorMap);
    }

    // Check if use type coloring is enabled for zone layer
    if (colorMode === COLOR_MODES.USE_TYPE && layer === 'zone') {
      return getBuildingColorByUseType(feature?.properties, useTypeColorMap);
    }

    return colors.disconnected;
  };

const FLOOR_HEIGHT = 3; // Standard floor height in meters

const calcPolygonWithZ = (feature) => {
  const name = feature?.properties?.[INDEX_COLUMN];
  const coords = feature?.geometry?.coordinates ?? [];

  if (name === null) return coords;

  const voidHeight = voidDeckHeight(feature?.properties);
  return coords.map((coord) =>
    coord.map((c) => [c[0], c[1], voidHeight]),
  );
};

const calcPolygonElevation = (feature) => {
  const name = feature?.properties?.[INDEX_COLUMN];
  const height_ag = Number(feature?.properties?.height_ag ?? 0);

  if (name === null) return height_ag;

  // Prevent negative elevation, which causes buildings to appear higher than height_ag
  return Math.max(height_ag - voidDeckHeight(feature?.properties), 0);
};

// Generate floor lines for a building polygon
const generateFloorLines = (features) => {
  const floorLines = [];

  features.forEach((feature) => {
    const coords = feature?.geometry?.coordinates?.[0]; // Get outer ring
    if (!coords || coords.length < 3) return;

    const baseHeight = voidDeckHeight(feature?.properties);
    const buildingHeight = calcPolygonElevation(feature);

    // Use floors_ag from properties if available, otherwise calculate from height.
    // `enclosedFloorsAg` excludes the void deck under either column form -- `floors_ag`
    // includes the void storeys alongside `void_deck`, but not alongside `height_vd`.
    const floorsAg = feature?.properties?.floors_ag;
    const numFloors = floorsAg
      ? Math.max(Math.round(enclosedFloorsAg(feature?.properties)), 0)
      : Math.floor(buildingHeight / FLOOR_HEIGHT);

    if (numFloors <= 0) return;

    // Calculate actual floor height based on building height and number of floors
    const actualFloorHeight = buildingHeight / numFloors;

    // Create a line for each floor
    for (let floor = 1; floor <= numFloors; floor++) {
      const floorHeight = baseHeight + floor * actualFloorHeight;

      // Create horizontal lines at each floor level
      const lineCoords = coords.map((coord) => [
        coord[0],
        coord[1],
        floorHeight,
      ]);

      floorLines.push({
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: lineCoords,
        },
        properties: {
          floor: floor,
          building: feature.properties[INDEX_COLUMN],
        },
      });
    }
  });

  return {
    type: 'FeatureCollection',
    features: floorLines,
  };
};

export default DeckGLMap;
