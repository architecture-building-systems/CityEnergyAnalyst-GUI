---
name: 'CEA-4 Spatial UBEM'
description: 'A map-centric design system with light and dark themes for urban building energy modelling: floating panels inside a 4-sided perimeter, shadcn/ui and Tailwind v4 tokens, and the official CEA palette.'
---

## Overview

CEA-4 is a precision workspace built around a full-bleed 2D/3D map. Controls float over the map in rounded panels, so users keep their spatial orientation while editing tables, running simulations and reading results.

The look is **Swiss cartographic clarity**: plain surfaces, hairline borders, high-contrast active controls, and CEA brand colours used only where they carry meaning.

- **Stack:** shadcn/ui on Tailwind v4. The CSS block under Colors is the source of truth for semantic tokens.
- **Themes:** Light and dark. Every rule applies to both unless it names one.
- **Icons:** `lucide-react` for interface icons (16–18px, 1.75px stroke). Existing SVGs in `src/assets/icons/` for CEA tools, carriers and card types. Do not use Material Symbols.
- **Behaviour:** Locking, stale results, Demo Mode and step rules live in `docs/design/workflow.md`. This file covers appearance and layout only.

## Colors

### Rules

1. **`primary`** (black in light, near-white in dark) marks the active step, the active mode and the one commit action on a surface (Run, Save, Create). Use at most one `primary` commit button per panel, sheet or dialog.
2. **Blue (`link`, `ring`, `selected`)** marks links, focus and selection. It is never a commit button.
3. **All other buttons** are `outline` or `ghost`.
4. **Brand colours are marks, not text or text backgrounds.** Use them for icons, bars, borders, map fills and charts. For text, use the paired `-foreground` token.
5. **Colour never carries meaning alone.** Pair it with an icon, a label or a pattern.
6. **Use tokens, not hex values,** in components, and avoid `dark:` overrides. If a component needs one, a token is missing.

### Semantic tokens

```css
@custom-variant dark (&:is(.dark *));

:root {
  /* shadcn/ui */
  --background: #f8f9fa;
  --foreground: #0b1c30;
  --card: #ffffff;
  --card-foreground: #0b1c30;
  --popover: #ffffff;
  --popover-foreground: #0b1c30;
  --primary: #000000;
  --primary-foreground: #ffffff;
  --secondary: #f2f3f4;
  --secondary-foreground: #0b1c30;
  --muted: #f2f3f4;
  --muted-foreground: #454d54;
  --accent: #f2f3f4; /* neutral hover; selection uses --selected */
  --accent-foreground: #0b1c30;
  --destructive: #8c1d27; /* error text and destructive buttons */
  --destructive-foreground: #ffffff;
  --border: #e2e4e9; /* decorative hairlines only */
  --input: #7f8086; /* control edges, at least 3:1 */
  --ring: #1471b0;

  /* CEA additions */
  --map-canvas: #f2f3f4;
  --link: #1471b0;
  --selected: #e8f2fa;
  --selected-foreground: #0e4f7c;
  --info: #e8f2fa;
  --info-foreground: #0e4f7c;
  --success: #e3f1e4;
  --success-foreground: #1f5e32;
  --caution: #fff1e9;
  --caution-foreground: #9a4315;
  --caution-border: #fab185;
  --alert: #fdece9; /* shared by warning and error; the icon gives severity */
  --alert-foreground: #8c1d27;
  --readonly: #f5f6f8;
  --readonly-foreground: #454d54;
  --mark-info: #1471b0; /* bars, edges and icons */
  --mark-warning: #000000;
  --stripe-derived: rgb(20 113 176 / 0.12);
  --stripe-computed: rgb(245 131 69 / 0.14);
  --backdrop: rgb(11 28 48 / 0.1);
  --elevation-panel:
    0 8px 24px -4px rgb(11 28 48 / 0.08), 0 2px 6px -1px rgb(11 28 48 / 0.04);
  --elevation-chrome: 0 12px 32px -6px rgb(11 28 48 / 0.12);
  --elevation-overlay: 0 4px 12px -2px rgb(11 28 48 / 0.16);
  color-scheme: light;
}

.dark {
  --background: #0e1318;
  --foreground: #e9edf1;
  --card: #1a2128;
  --card-foreground: #e9edf1;
  --popover: #222a32;
  --popover-foreground: #e9edf1;
  --primary: #f8f9fa;
  --primary-foreground: #0b1c30;
  --secondary: #28313a;
  --secondary-foreground: #e9edf1;
  --muted: #28313a;
  --muted-foreground: #a9b2bb;
  --accent: #28313a;
  --accent-foreground: #e9edf1;
  --destructive: #f6958f;
  --destructive-foreground: #3a0a0f;
  --border: #313b45;
  --input: #7f8891;
  --ring: #7c9cca;

  --map-canvas: #12181e;
  --link: #7c9cca;
  --selected: #163a55;
  --selected-foreground: #cfe4f5;
  --info: #163a55;
  --info-foreground: #cfe4f5;
  --success: #1b3a25;
  --success-foreground: #b2dbb7;
  --caution: #43240f;
  --caution-foreground: #fab185;
  --caution-border: #9a4315;
  --alert: #451a1e;
  --alert-foreground: #fcd9d2;
  --readonly: #1f272f;
  --readonly-foreground: #a9b2bb;
  --mark-info: #7c9cca;
  --mark-warning: #ffffff;
  --stripe-derived: rgb(124 156 202 / 0.2);
  --stripe-computed: rgb(245 131 69 / 0.2);
  --backdrop: rgb(0 0 0 / 0.4);
  --elevation-panel: 0 8px 24px -4px rgb(0 0 0 / 0.4);
  --elevation-chrome: 0 12px 32px -6px rgb(0 0 0 / 0.5);
  --elevation-overlay: 0 4px 12px -2px rgb(0 0 0 / 0.6);
  color-scheme: dark;
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-map-canvas: var(--map-canvas);
  --color-link: var(--link);
  --color-selected: var(--selected);
  --color-selected-foreground: var(--selected-foreground);
  --color-info: var(--info);
  --color-info-foreground: var(--info-foreground);
  --color-success: var(--success);
  --color-success-foreground: var(--success-foreground);
  --color-caution: var(--caution);
  --color-caution-foreground: var(--caution-foreground);
  --color-caution-border: var(--caution-border);
  --color-alert: var(--alert);
  --color-alert-foreground: var(--alert-foreground);
  --color-readonly: var(--readonly);
  --color-readonly-foreground: var(--readonly-foreground);
  --color-mark-info: var(--mark-info);
  --color-mark-warning: var(--mark-warning);
  --color-backdrop: var(--backdrop);
  --shadow-panel: var(--elevation-panel);
  --shadow-chrome: var(--elevation-chrome);
  --shadow-overlay: var(--elevation-overlay);
}
```

shadcn/ui's stock destructive button may set `text-white`. Change it to `text-destructive-foreground`, because the dark theme uses a light red fill.

### Dark theme beyond shadcn/ui

- **Brand palette:** the same values in both themes, so results keep their colours. `cea-uuen-blue` is weak on dark surfaces, so interface marks use `mark-info` instead.
- **Basemap:** follows the theme. Dark needs its own map styles, with and without labels, using `map-canvas` as the ground colour.
- **Backend plots:** always sit on a white card in both themes, because the backend sets their backgrounds and text colours. Restyling them for dark is later work.
- **Swatches:** in legends and dark-theme map layers, give `cea-black` a 1px `muted-foreground` outline so coal stays visible.
- **Exports:** images, reports and shared canvases always use the light theme.

### CEA brand palette

Values match `cea/visualisation/format/plot_colours.py`. If they differ, the Python file wins.
The same values apply in both themes. In `@theme`, register each as `--color-<name>` (for example `--color-cea-red`).

```yaml
colors:
  cea-uuen-blue: '#1471B0'
  cea-uuen-blue-light: '#7C9CCA'
  cea-uuen-blue-lighter: '#CED7EA'
  cea-red: '#F04D5B'
  cea-red-light: '#F6958F'
  cea-red-lighter: '#FCD9D2'
  cea-red-lightest: '#FDECE9'
  cea-red-dark: '#BF6260'
  cea-blue: '#3FC0C2'
  cea-blue-light: '#97D6D7'
  cea-blue-lighter: '#DBF0EF'
  cea-blue-lightest: '#EDF7F7'
  cea-yellow: '#FFD11D'
  cea-yellow-light: '#FFE185'
  cea-yellow-lighter: '#FFF3D3'
  cea-yellow-lightest: '#FFF9E9'
  cea-brown: '#AE9448'
  cea-brown-light: '#C9B787'
  cea-brown-lighter: '#E9E1CF'
  cea-purple: '#AB5F7F'
  cea-purple-light: '#C695A7'
  cea-purple-lighter: '#E7D6DB'
  cea-green: '#7EC78F'
  cea-green-light: '#B2DBB7'
  cea-green-lighter: '#E3F1E4'
  cea-green-lightest: '#F1F8F2'
  cea-orange: '#F58345'
  cea-orange-light: '#FAB185'
  cea-orange-lighter: '#FEE2CF'
  cea-orange-lightest: '#FFF1E9'
  cea-grey: '#7F8086'
  cea-grey-light: '#A2A1A6'
  cea-grey-lighter: '#C9C8CB'
  cea-teal: '#008080'
  cea-teal-lighter: '#CCFFE5'
  cea-cyan: '#00B7EB'
  cea-cyan-lighter: '#D2F3FF'
  cea-black: '#000000'
  cea-white: '#FFFFFF'
  light:
    primary: '#000000'
    on-primary: '#FFFFFF'
    secondary: '#F2F3F4'
    on-secondary: '#0B1C30'
    background: '#F8F9FA'
    on-background: '#0B1C30'
    surface: '#FFFFFF'
    on-surface: '#0B1C30'
    surface-variant: '#F2F3F4'
    on-surface-variant: '#454D54'
    outline: '#7F8086'
    outline-variant: '#E2E4E9'
    error: '#8C1D27'
    on-error: '#FFFFFF'
    error-container: '#FDECE9'
    on-error-container: '#8C1D27'
  dark:
    primary: '#F8F9FA'
    on-primary: '#0B1C30'
    secondary: '#28313A'
    on-secondary: '#E9EDF1'
    background: '#0E1318'
    on-background: '#E9EDF1'
    surface: '#1A2128'
    on-surface: '#E9EDF1'
    surface-variant: '#28313A'
    on-surface-variant: '#A9B2BB'
    outline: '#7F8891'
    outline-variant: '#313B45'
    error: '#F6958F'
    on-error: '#3A0A0F'
    error-container: '#451A1E'
    on-error-container: '#FCD9D2'
```

### Energy carriers

Every chart, map layer, legend and Sankey uses these pairs, from `CARRIER_COLOURS` in the same file. Do not reuse them to mean anything else in a chart that shows carriers.

| Carrier code | Main         | Light                |
| :----------- | :----------- | :------------------- |
| `GRID`       | `cea-red`    | `cea-red-lighter`    |
| `NATURALGAS` | `cea-brown`  | `cea-brown-lighter`  |
| `OIL`        | `cea-grey`   | `cea-grey-lighter`   |
| `COAL`       | `cea-black`  | `cea-grey-light`     |
| `WOOD`       | `cea-green`  | `cea-green-lighter`  |
| `SOLAR`      | `cea-yellow` | `cea-yellow-lighter` |
| `BIOGAS`     | `cea-teal`   | `cea-teal-lighter`   |
| `DRYBIOMASS` | `cea-orange` | `cea-orange-lighter` |
| `WETBIOMASS` | `cea-purple` | `cea-purple-lighter` |
| `HYDROGEN`   | `cea-cyan`   | `cea-cyan-lighter`   |
| Any other    | `cea-grey`   | `cea-grey-lighter`   |

## States

### Controls

| State               | Rule                                                                         |
| :------------------ | :--------------------------------------------------------------------------- |
| Hover               | `accent` fill                                                                |
| Focus               | 2px `ring` outline with 2px offset, on every interactive element             |
| Selected            | `selected` fill, `selected-foreground` text                                  |
| Active step or mode | `primary` fill, `primary-foreground` text                                    |
| Disabled            | `muted` fill, `muted-foreground` text, no shadow; a tooltip gives the reason |
| Invalid input       | `destructive` border, with an icon and message below in `destructive` text   |

### Tables and topology

Stripes run at 135° in 4px bands. Bars are inset on the left: 2px on a cell, 3px on a row.

| State              | Rule                                                                   | Meaning                                                                                |
| :----------------- | :--------------------------------------------------------------------- | :------------------------------------------------------------------------------------- |
| `selected-row`     | `selected` fill                                                        | Row is selected, here and on the map                                                   |
| `edited-cell`      | `selected` fill, 2px `mark-info` bar, no stripe                        | Unsaved change                                                                         |
| `readonly-cell`    | `readonly` fill, `readonly-foreground` text                            | Value cannot be edited here                                                            |
| `drift-derived`    | `stripe-derived`, `mark-info` bar; dashed `mark-info` topology edge    | Confirmed mismatch with the database (`envelope`, `hvac`, `supply`, `zone.const_type`) |
| `drift-computed`   | `stripe-computed`, `cea-orange` bar; dashed `cea-orange` topology edge | Possible mismatch (`indoor-comfort`, `internal-loads`, `zone.use_type*`)               |
| `missing-geometry` | `alert` fill, 3px `cea-red` bar                                        | Row has no footprint on the map                                                        |

A solid `mark-info` topology edge means synced. Selection, hover and row states show through `readonly-cell`.

### Status

| Status                     | Surface and text                   | Icon                 |
| :------------------------- | :--------------------------------- | :------------------- |
| Info, job running          | `info`                             | `mark-info`          |
| Job queued                 | `muted`                            | `muted-foreground`   |
| Ready to run               | `info`                             | `mark-info`          |
| Needs other steps, skipped | `muted`                            | `muted-foreground`   |
| Success, job done          | `success`                          | `success-foreground` |
| Caution, stale results     | `caution`, with `caution-border`   | `caution-foreground` |
| Warning                    | `alert` surface, `foreground` text | `mark-warning`       |
| Error, job failed          | `alert`                            | `cea-red`            |

Some statuses share a colour, so where the label is hidden (the collapsed simulation plan), each one keeps its own lucide icon: Ready `circle`, Needs other steps `circle-dashed`, Queued `clock`, Running `loader-circle` (spinning), Done `circle-check`, Failed `circle-x`, Skipped `circle-slash`, Stale `rotate-ccw-clock`.

## Typography

- **Red Hat Text:** headings and KPI figures.
- **Instrument Sans:** all other interface text.
- **Source Code Pro** with `tabular-nums`: building IDs, codes, coordinates and numeric cells.

Bundle all three through `@fontsource` so the desktop app works offline. Never load fonts from a CDN. The smallest text size is 12px.

```yaml
typography:
  headline-lg:
    {
      fontFamily: 'Red Hat Text',
      fontSize: 22px,
      fontWeight: 600,
      lineHeight: 28px,
      letterSpacing: -0.25px,
    }
  headline-md:
    {
      fontFamily: 'Red Hat Text',
      fontSize: 18px,
      fontWeight: 600,
      lineHeight: 24px,
      letterSpacing: -0.15px,
    }
  title-lg:
    {
      fontFamily: 'Instrument Sans',
      fontSize: 15px,
      fontWeight: 600,
      lineHeight: 20px,
      letterSpacing: 0px,
    }
  title-md:
    {
      fontFamily: 'Instrument Sans',
      fontSize: 13px,
      fontWeight: 600,
      lineHeight: 18px,
      letterSpacing: 0px,
    }
  body-md:
    {
      fontFamily: 'Instrument Sans',
      fontSize: 13px,
      fontWeight: 400,
      lineHeight: 19px,
      letterSpacing: 0px,
    }
  body-sm:
    {
      fontFamily: 'Instrument Sans',
      fontSize: 12px,
      fontWeight: 400,
      lineHeight: 17px,
      letterSpacing: 0px,
    }
  label-lg:
    {
      fontFamily: 'Instrument Sans',
      fontSize: 13px,
      fontWeight: 500,
      lineHeight: 18px,
      letterSpacing: 0.1px,
    }
  label-md:
    {
      fontFamily: 'Instrument Sans',
      fontSize: 12px,
      fontWeight: 500,
      lineHeight: 16px,
      letterSpacing: 0.1px,
    }
  mono-md:
    {
      fontFamily: 'Source Code Pro',
      fontSize: 12px,
      fontWeight: 400,
      lineHeight: 16px,
      letterSpacing: 0px,
    }
```

In `@theme`, register each style as `--text-<name>` with its line height, weight and letter spacing. Also register the names as font sizes in `tailwind-merge`. Otherwise `cn()` can treat `text-body-md` as a colour and drop it when a text colour is also set.

## Layout & Spacing

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
```

### Perimeter

A lane on each edge holds compact pills and rails. Panels open inward from the lanes and never overlap them.

| Element                  | Size and position                                                                                                                 |
| :----------------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| Viewport inset           | 16px on all sides                                                                                                                 |
| Context pill and stepper | 44px high each, 8px apart, top centre                                                                                             |
| Utility pill             | 44px high, top right                                                                                                              |
| Icon rails               | 44px wide including border; 36px buttons, 3px padding                                                                             |
| Map controls             | 44px wide, lower right; 32px buttons                                                                                              |
| KPI and legend card      | At most 68px high, bottom left, with the scale bar beside it                                                                      |
| Bottom dock              | 44px high, bottom centre                                                                                                          |
| Map attribution          | Bottom right, below the map controls                                                                                              |
| Rail to panel gap        | 12px                                                                                                                              |
| Side panels              | 360px wide by default, 340–380px allowed                                                                                          |
| Simulation graph panel   | Fills the width left beside the 360px form, 12px gap; the graph closes up its spacing to fit, then pans; text stays at least 12px |
| Panel and rail top       | 124px from the viewport top; 164px when the 32px wizard pill is showing                                                           |
| Bottom drawer            | 260–340px high, resizable, 96px from the viewport bottom                                                                          |
| Floating sheets          | Top at 124px; 16px inset on the other sides                                                                                       |
| Toasts                   | Top centre, 124px from the viewport top, 384px wide                                                                               |

### Viewports

- **1280px and wider:** full layout.
- **768–1279px:** the inspector and bottom drawer are mutually exclusive, and at least 55% of the map stays visible. The simulation graph is exempt while it is open.
- **Below 768px:** not supported yet. Show a message asking for a wider window. Do not shrink the desktop layout to fit; mobile will get its own UI design.

### Density

- **Comfortable** (tool lists, KPI cards): 12px vertical padding.
- **Compact** (data tables): 32px rows, 6px vertical cell padding.

### Layers

| Layer                  | Class  | Contents                                               |
| :--------------------- | :----- | :----------------------------------------------------- |
| Map                    | `z-0`  | Map canvas                                             |
| Panels                 | `z-10` | Side panels, bottom drawer, wizard card                |
| Side and bottom chrome | `z-20` | Rails, map controls, KPI card, dock, attribution       |
| Sheets                 | `z-30` | Database Editor, Upload / Download, and their backdrop |
| Top chrome             | `z-40` | Context pill, stepper, utility pill                    |
| Overlays               | `z-50` | Menus, popovers, tooltips, dialogs                     |

Overlays share one layer because shadcn/ui portals them, so the most recently opened one sits on top. Sonner manages its own toast layer above everything.

## Elevation & Depth

Surfaces are solid `card` with a 1px `border`. Sheets sit over a flat `backdrop` dim. In dark, depth comes mainly from lighter surfaces: `background`, then `card`, then `popover`.

- **`shadow-panel`:** panels, drawers, sheets and the KPI card.
- **`shadow-chrome`:** pills, rails and map controls.
- **`shadow-overlay`:** menus, popovers, dialogs and toasts.
- **No shadow:** anything nested inside a panel.

### Translucent panels (optional)

A user setting, off by default. When on:

- Pills, rails, map controls, the KPI card and side panels use `card` at 90% opacity with a 12px backdrop blur.
- Drawers, sheets, tables, menus and dialogs stay solid.
- Links on translucent surfaces use `foreground` with an underline, because blue can lose contrast over the map.
- `prefers-reduced-transparency` overrides the setting and keeps everything solid.

Components read one shared surface style. They never set opacity or blur themselves.

## Shapes

These replace the radii that shadcn/ui derives from `--radius`.

```css
@theme {
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-xl: 16px;
  --radius-2xl: 20px;
}
```

```yaml
rounded:
  sm: 6px
  md: 8px
  lg: 12px
  xl: 16px
  2xl: 20px
  full: 9999px
```

| Radius         | Use                                                |
| :------------- | :------------------------------------------------- |
| `rounded-sm`   | Checkboxes, tabs inside a tab list                 |
| `rounded-md`   | Buttons, inputs, list items                        |
| `rounded-lg`   | Cards inside panels, tables, menus                 |
| `rounded-xl`   | Rails, KPI card, dialogs                           |
| `rounded-2xl`  | Panels, drawers, sheets                            |
| `rounded-full` | Top pills, dock, badges, and buttons inside a pill |

## Motion

Animate only `transform` and `opacity`, plus colour on hover. Under `prefers-reduced-motion`, remove movement and keep instant state changes.

```yaml
motion:
  state-change: { duration: 100ms, timingFunction: ease-out }
  surface-enter:
    { duration: 220ms, timingFunction: 'cubic-bezier(0.2, 0, 0, 1)' }
  surface-exit:
    { duration: 150ms, timingFunction: 'cubic-bezier(0.3, 0, 1, 1)' }
```

## Voice & Content

- **Tone:** technical, concise and matter-of-fact.
- **Sentence case:** buttons, tabs, menu items and notices (`Run simulation`, `Filter on selection`).
- **Title Case:** the three step names, tool names and KPI labels (`Solar Radiation Analysis`, `Total Gross Floor Area`).
- **Terms:** a **building** is one footprint (`B1000`). The **zone** is the study area containing those buildings. Write `15 buildings`, not `15 zones`. Also use **project**, **scenario**, **archetype**, **envelope** and **thermal network**.
- **Numbers:** full values with separators in tables and inspectors (`49,973 m²`); compact values only in KPI cards and legends (`81k m²`). Always show the unit, smaller and muted beside KPI figures.
- **Compound units:** `W/m²K`, `J/m²K`, `kWh/m²`, `kgCO₂/m²`.
- **Unavailable actions:** say why, then give the next step (`Read-only demo scenario. Sign in to work with your own projects.`).

## Components

Build on shadcn/ui. Add a custom component only where the table says so.

| Component                              | Base                                 | Key rule                                                                                 |
| :------------------------------------- | :----------------------------------- | :--------------------------------------------------------------------------------------- |
| Button                                 | `Button`                             | `default` is the `primary` commit action; also `outline`, `ghost`, `destructive`, `link` |
| Input, select, checkbox                | `Input`, `Select`, `Checkbox`        | 32px high (checkbox excepted), `input` border, label above                               |
| Tabs, segmented toggle                 | `Tabs`, `ToggleGroup`                | Tabs use `selected`; mode toggles use `primary`                                          |
| Badge, chip                            | `Badge`                              | Status colours only                                                                      |
| Card                                   | `Card`                               | No shadow when nested in a panel                                                         |
| Dialog                                 | `AlertDialog`, `Dialog`              | One commit action, on the right                                                          |
| Popover, menu, tooltip                 | `Popover`, `DropdownMenu`, `Tooltip` | `shadow-overlay`                                                                         |
| Toast                                  | `Sonner`                             | One toast per job, updated in place                                                      |
| Data table                             | Custom                               | Uses the table states above                                                              |
| Context pill, stepper, icon rail, dock | Custom                               | `shadow-chrome`; every icon button has a tooltip and an accessible name                  |
| Floating panel, drawer, sheet          | Custom                               | `shadow-panel`, `rounded-2xl`                                                            |

Sticker sheets are planned for these variants, at the paths below. None are in the repo yet.

- **Button** → `components/button.html`: `button-primary`, `button-primary-disabled`, `button-secondary`, `button-icon`, `button-icon-active`, `button-with-icon`
- **Card** → `components/card.html`: `card-elevated`, `card-action`, `card-interactive-2`
- **Table** → `components/table.html`: `table-standard`, `table-selectable`
- **Tabs** → `components/tabs.html`: `tabs-horizontal`, `tabs-with-icon`
- **Typography** → `components/typography.html`: `typography-display`, `typography-body`, `typography-label`, `typography-mono`
