# Canvas Builder

Side-by-side comparison dashboard: a Zustand store for views and cards, a `react-grid-layout` canvas for placing tiles, and Plotly charts aligned across columns. Implementation reasons are in comments next to the code; this file covers what spans several files.

## Views

`canvasStore.view` decides the layout. `CanvasPage` renders `LaunchView` or `ComparisonView`.

| View             | Columns                                | Cards stored in            |
| ---------------- | -------------------------------------- | -------------------------- |
| `launch`         | 1                                      | `launchCards`              |
| `inter-scenario` | 1 per scenario, origin first           | `columnCards[columnIndex]` |
| `inter-whatif`   | 1 per what-if, origin first            | `columnCards[columnIndex]` |
| `pathway-single` | 1 per state year of the chosen pathway | `columnCards[columnIndex]` |
| `pathway-multi`  | 1 row per pathway, no card grid        | n/a (`<PathwayMultiView>`) |

- Entering a comparison clones `launchCards` into every column. `stopCompareMode` keeps the origin's cards and the picks (`comparisonSetup`), so the user can resume. `startOver` clears both.
- `PathwayCompareSelect` picks pathways: one enters `pathway-single`, two or more `pathway-multi`. It is offered only when `useHasSimulatedPathway()` is true, because baked but unsimulated states have no results.

## Cards

`CanvasColumn` picks the card body from `card.type`: `plot`, `kpi`, `map`, `text` or `divider` (`FeatureCard*.jsx`, all wrapped in `FeatureCardShell`). `makeCard` in `canvasStore.js` defines the fields of each type.

The column's primary map is not a card. Its position is `mapPos`, or `columnMapPos` while mirrors are unlocked.

### DO: Know which edits reach every column

Every column has its own copy of each card, with the same card and plot ids. Pass the column index to store actions, or `'launch'` in the launch view.

- **All columns:** `addCard`, `removeCard`, `replaceKpiCard`, `addPlot`, `removePlot`, `setCardDividerConfig`, and `applyCardLayouts` while `mirrorsLocked` is on.
- **One column:** `updatePlot`, `setCardText`, `setCardFilters`, `setCardMapView`, `setCardMapLayerParameters`.

Column 0 is the origin. Other columns (`lockedReadOnly`) cannot add or delete cards or plots, but can edit their own plot parameters and map card settings.

### DO: Respect the two edit switches

- `enableEdit` off hides every editing control, for a clean snapshot. Check it in any new control.
- `fixLayout` on stops dragging and resizing only.

### DO: Save new canvas state in both places

Add persisted state to `canvasPersistableSelector` (autosave and undo) **and** to `utils/canvasSerialize.js` (the YAML shape, both directions). Leave temporary UI state out of both. Load a canvas through `applyLoadedCanvas`, which bumps `loadVersion` so autosave does not write it straight back.

## Scenario context

### DO: Translate a column's scenario before sending a request

A `pathway-state` column's `scenario` is a state folder path built in the browser. It identifies the column, but the backend accepts only scenario names:

- KPI cards, map cards and column maps: `useScenarioRequestContext(scenario)` returns `{ scenario, childScenario }`.
- Plots: pass `scenarioContext = { scenarioName, pathwayName?, year? }` to `useFetchCustomPlot`.
- Map layer choices: read `useScopedProjectScenario()`, not the project store.
- A map that is not a column: `<CanvasMap scenario={parent} childScenario={{ pathway_name, year }} />`.

### DON'T: Put a scenario in `plotConfig.parameters.scenario`

Pass `scenarioOverride` to `onOpenDrawer` to scope a column's plot form. The backend resolves the scenario from headers; see `features/jobs/AGENTS.md`.

## Plots

- Every plot needs a `plotConfig.script`. New plots go through `PlotEditModal`, which reuses the main `<Tool>` form with `onRunOverride`.
- `onOpenDrawer({ plotConfig, onSave })` stages an edit. Nothing is stored until `onSave` runs, when the user clicks Run.
- Plot menus and quick picks come from `PLOT_GROUPS` in `features/plots/constants`, and map menus from `useMapLayerCategories()`. Don't hardcode either.

### DO: Align plots after they render

`usePlotAlignment` changes the rendered figures, because Plotly's axis ranges are only known after layout. Figures in the same slot share a y-axis range, or a vertical scale for Sankeys.

- A Sankey's height must encode its total, so never stretch one to fill its share of a card.
- `utils/sankeyScale.js` mirrors the backend's `sankey_scale.py`. Keep them in step.
- An area marked `data-sankey-aligned` is scaled by the aligner, not its card. Remove the mark when its partner goes, or the card keeps its old height.
- To resize a figure, clear its inline `width` and `height` first (see `fitPlotToParent`), or the backend's fixed size wins.

## Maps

`mapStore` is shared with the main map. Each map card also has its own store (`components/mapInstance.js`):

- **Layer state** (category, layer, parameters, legend, range) always belongs to the card.
- **View state** (camera, visibility, labels, colours, filters) follows `mapStore` while `mapsLinked` is on, and belongs to the card when it is off.
- Read both through the `useScoped*` hooks, which fall back to `mapStore` outside a card.
- `pathway-multi` rows use `ForceScopedMapContext`, so they always use their own store. Their view is saved in `pathwayMultiMapViews`.

Saved view toggles (`utils/mapView`) are in `card.mapView` and `canvasStore.mapView`. On mount, only set defaults for values that are unset, or they overwrite the restored view. Loading a canvas also changes the main map's toggles.

State maps pass `showNetworks` to draw the state's thermal networks (`useStateNetworks`, `utils/networkOverlay`).

## Layout pitfalls

- **Keep `absolutePositionStrategy`.** The library's default `transform` animates the tile size, and deck.gl then fails with a `maxTextureDimension2D` error.
- **Don't set `overflowX` on `columnsRowStyle`.** It becomes the scrolling ancestor and stops the title row from sticking.
- **Keep `MAP_ANCHOR_W/H` and the grid constants in `CanvasColumn` in step.** Together they set the map's launch size and where new cards land.
- **Keep the toolbar in `CanvasMap` inline-styled.** The main map's `MapControls` bring `Toolbar.css` rules that misplace the icons.

## Style

- Use colours from `constants/theme`, and prefer `assets/icons` over `@ant-design/icons`.
- Use `CircleActionButton` for blue circle and label buttons.
- Hide a control that does not work yet instead of showing it disabled.
- Keep helpers out of component files (see `utils/`), so Fast Refresh works.
