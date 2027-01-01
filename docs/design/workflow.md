# CEA-4 workflow spec

Product behaviour for the CEA-4 workspace. Appearance and layout are in `DESIGN.md` at the repo root.

## Steps

The stepper runs `1. Create & Edit` › `2. Simulate` › `3. Visualise & Analyse`.

| Step                   | Contains                                                                                                                                     | Bottom dock                          |
| :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------- |
| 1. Create & Edit       | Data Management, Archetypes Mapper, weather and geometry helpers, import and export, Zone Data, editable Inspector, writable Database Editor | Zone Data and the current selection  |
| 2. Simulate            | Physics and energy simulation scripts                                                                                                        | Read-only lock status, no drawers    |
| 3. Visualise & Analyse | Map Layers, Plots & Charts, Canvas Builder, Reports                                                                                          | Read-only selection chip, no drawers |

## Locking

- Running a simulation or a Step 1 setup job locks Step 1 **for that scenario only**. Other scenarios stay editable.
- The locked step shows a lock icon, and the dock names the kind of job holding the lock: `Editing locked while simulation runs` or `Editing locked while setup job runs`.

## Stale results

- A simulated scenario can still be edited in Step 1.
- Saving warns which results will become outdated and offers **Duplicate scenario first**.
- Affected outputs show `Stale · Re-run` in Steps 2 and 3.
- A result is stale when any of these changed after it was made:
  - a Step 1 input it uses
  - its own saved settings, except those that cannot affect results, such as the number of CPUs
  - a result it was built from, because that was re-run or is itself stale
- The backend works this out before each run decides which steps to skip, so a run never reuses a stale result.

## Simulation plan

Step 2 opens on a list of stages in running order, not a toolbar of equal icons. The list collapses to an icon rail, where each stage has a status icon and a tooltip. A `List | Graph` switch shows the same plan as connected nodes.

- **Stages:** Solar Radiation Analysis, Energy Demand Forecasting, Renewable Energy Potentials (optional), Thermal Network Design (optional), Life Cycle Analysis, Supply System Optimisation. Utilities sit below the list, outside the sequence.
- **Status:** each script shows `Ready`, `Needs 2 steps`, `Queued`, `Running`, `Done`, `Failed`, `Skipped` or `Stale`.
- **Stage status:** a stage shows the first of these that any of its scripts has: `Failed`, `Running`, `Queued`, `Stale`, `Skipped`, `Ready`, `Needs n steps`, `Done`. It is therefore `Done` only when all its scripts are. The tooltip counts each status, such as `1 failed, 2 done`.
- **Order comes from the inputs each script declares**, not from its position in the list. Demand needs radiation and occupancy, but not renewable potentials.

### Graph view

- `List` is the default. `Graph` is for seeing dependencies and following a run.
- One node per script, with work flowing left to right. Nodes show the same statuses as the list.
- Selecting a node highlights everything it needs and opens the same form as the list. Switching views keeps the selection.
- Solid lines are required inputs and dashed lines are optional inputs.
- Read-only: users cannot add, remove or reconnect nodes. The backend supplies the nodes and connections for both views.
- Several nodes can show `Running` at once when steps run in parallel.

### Runs

- Choosing a script shows every step its run needs. One button runs them all in order (`Run 3 steps`). Prerequisites that are done and not stale are skipped. The chosen script always runs, even if it is already `Done`.
- To check results before continuing, run a prerequisite on its own first. Later runs skip it if it is `Done` and not stale.
- `Settings` opens a prerequisite's form, with `Return to Load Modelling` to go back. Settings for every step are fixed when the run starts.
- Optional inputs, such as photovoltaic potentials for District Supply System, are offered as checkboxes and add their own steps to the run.
- Each step keeps its own status and log.
- If a step fails, only the steps that depend on it are skipped. Independent steps still run, and finished steps stay `Done`. A failed optional input also blocks the step it was added for, because the user asked for it to be included.
- If the user stops the run, running steps are cancelled and no more steps start.
- Step 1 stays locked until the whole run ends, including between steps.
- If a Step 1 input is missing, the run cannot start. The form names the input and links to Step 1.

## Moving between steps

- A Step 1 prerequisite in `ScriptSuggestions` jumps to Step 1, with a `Return to Simulate` breadcrumb. The jump is unavailable while Step 1 is locked.
- When a job finishes, the user stays in Step 2. Step 3 gets a "new results" dot and the toast links to `View results`.

## Top chrome

- **Context pill:** brand, project switcher, scenario switcher and job status.
- **Utility pill:** Demo badge (when active), Global Settings, and Sign in or Account. Electron has no Sign in.
- **Global Settings:** Preferences (see below); Extensions (`Pathways [BETA]`); Help & Docs (Learning Camp, Docs, Report Issue, GitHub); Download Manager (web); Backend Status (Electron); and the app version.

### Preferences

| Setting            | Options             | Default  |
| :----------------- | :------------------ | :------- |
| Theme              | System, Light, Dark | System   |
| Translucent panels | On, Off             | Off      |
| Units              | As today            | As today |

Theme and translucency are saved per device and apply immediately, without a reload. Changing the theme keeps the map camera, selection and unsaved edits.

## Inspector

- Follows the current selection.
- With several buildings selected, Step 1 switches to bulk editing and shows `Mixed` where values differ. Step 3 shows aggregated charts.
- Archetype chips (`STANDARD2 ↗`, `OFFICE ↗`) open the Database Editor at that entry.

## Map controls

Layers, 3D, reset camera, compass, zoom in and out, and hide overlays.

## Pathway Builder

Hidden by default. It appears when a pathway is created from the scenario switcher, or when `Pathways [BETA]` is enabled in Global Settings. Neither option is offered in Demo Mode, because the demo API does not support pathways.

## Secondary workspaces

| Workspace                          | Presentation                                                                                                                                       |
| :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create Scenario                    | On the live main map, with no second WebGL context. Wizard progress pill below the stepper, polygon tools in the left rail, form card on the right |
| Database Editor, Upload / Download | Floating sheet over the dimmed map, closed with `×` at top right                                                                                   |
| Canvas Builder                     | Full canvas under Step 3, without the map underneath                                                                                               |

The context pill, stepper and utility pill stay visible in all of them.

### Database Editor

- Views: `Table` and `Topology`.
- Writable in Step 1 when unlocked. Read-only from Steps 2 and 3 and in Demo Mode.
- The Topology inspector shows the impact of a change (`5 of 15 buildings`). Archetype Lock is set per scenario, not per building. When it is on for the active scenario, saving re-maps the buildings that use a changed archetype.

## Demo Mode

- Opens on Step 3.
- Hides the job status pill and all Pathway Builder controls, including `Pathways [BETA]` in Global Settings.
- Step 1 and the Database Editor can be browsed but not edited.

## Not supported yet

**Mobile:** windows narrower than 768px show a message asking for a wider window. A separate mobile UI will be designed later. Decide first which tasks it covers, for example viewing results and job status, before designing screens.
