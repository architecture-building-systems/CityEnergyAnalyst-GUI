# Guidelines for LLMs

## Agent documentation

- Name agent docs `AGENTS.md` and symlink `CLAUDE.md` to it in the same directory.
- Only create one where a directory has complex patterns that are not obvious from the code. Aim for under 150 lines: what to do, in headers and bullets.
- **When a code change makes an `AGENTS.md` inaccurate, or adds an equally non-obvious pattern, update it in the same change.**
- Never add status notes, changelog entries, time estimates, or issue/PR references.
- Don't commit planning documents (`*-plan.md`, checklists). Put proposals in a GitHub issue and implementation decisions in the PR description. Lasting specifications go in `docs/`.

## Project overview

React frontend for City Energy Analyst (CEA), an urban building energy simulation platform. JavaScript (no TypeScript), Vite, Ant Design, Zustand, TanStack Query, and MapLibre/deck.gl.

- `src/app/` - top-level pages and routing
- `src/features/<name>/` - feature code: components, hooks, stores, API calls. Check for an `AGENTS.md` before editing one.
- `src/components/`, `src/hooks/`, `src/stores/`, `src/utils/` - shared code
- `src/lib/` - API clients, Socket.io, telemetry
- `electron/` - desktop main process; `electron/cea/` installs and runs the CEA backend

Imports resolve from `src/` (e.g. `import { apiClient } from 'lib/api/axios'`).

## Commands

- `yarn dev` - web version (needs a running backend); `yarn electron:dev` - desktop version
- `yarn test` - all tests; `yarn vitest run <path>` - some of them
- `yarn lint` - lint, including Prettier formatting; `yarn lint:fix` also fixes
- `eslint-suppressions.json` lists existing lint errors. Never add to it; after fixing a listed error, run `yarn lint --prune-suppressions`.
- `yarn build` - web build; `yarn build-electron` - desktop bundles without packaging

Use `yarn`, not `npm`. Change `yarn.lock` only with an intended dependency change.

## Architecture

- **Two targets, one codebase**: a single-user desktop app (Electron, local backend) and a multi-user web app (remote backend, sign-in, public demo). Say which one a solution was designed for and flag tradeoffs. `window.api` only exists in Electron, so guard every use. Don't assume the browser can reach the scenario's files on disk.
- **State ownership**: the backend owns persisted files, derived data, auth and job lifecycle. The GUI owns UI, form and selection state, multi-step sequences, optimistic updates and refetch timing. Don't recompute in the GUI what the backend can return.
- **Server data vs. UI state**: use TanStack Query for data fetched from the backend and Zustand for client state in new code.
- **Demo mode**: the public demo is read-only. Wrap write-only UI in `HiddenInDemo` (or `withHiddenInDemo`), and use `getScenarioClient()` for scenario reads that must work in it.
- **Unsaved changes**: `stores/navigationStore` blocks navigation; use it instead of a separate guard.

## Backend integration

- **URL**: `VITE_CEA_URL` (`http://localhost:5050` in development).
- **Scenario context**: send it as `X-CEA-Project`, `X-CEA-Scenario-Name` and `X-CEA-Child-Scenario` headers, never in query strings. Build them with `activeScenarioHeaders()` or `scenarioHeaders()` from `lib/api/scenarioContext`.
- **Socket.io**: call `waitForConnection()` from `lib/socket` before registering event listeners.
- **Desktop environment**: on first launch the app downloads pixi and builds the CEA Python environment (`electron/cea/env.js`) from the `pixi.lock` and wheel attached to the matching CEA release. `electron/cea/process.js` starts the backend.
- **Backend code**: look for a local checkout at `../CityEnergyAnalyst`, and read `cea/interfaces/dashboard/AGENTS.md` there before relying on or changing an endpoint. If it is missing, ask the user where it is.
- **Cross-repo changes**: the two repos merge separately. Where practical, keep the GUI working with a backend that lacks the new field or route; otherwise state the required merge order in the PR.

## UI and design

- **Build UI with Ant Design for now.** `DESIGN.md` (appearance) and `docs/design/workflow.md` (behaviour) specify the planned CEA-4 interface on shadcn/ui and Tailwind, neither of which is installed.
- Don't add shadcn/ui or Tailwind, or restyle existing screens to match `DESIGN.md`, unless the task is part of that migration.

## Code quality

- Extract a helper only when it adds real value, not for a 1-2 line wrapper or where inline code is clearer.
- Put tests next to the code as `<name>.test.js` or `.test.jsx`. Cover logic and user-visible behaviour, not styling.

## Commits and pull requests

Follow `CONTRIBUTING.md`. Key rules:

- Branch from `master` and keep each PR to one thing. PRs are squash-merged, so the PR title becomes the commit subject: a plain imperative sentence with no `feat:`/`fix:` prefix.
- Run the tests and lint before opening a PR.
- When drafting a PR description, including via `gh`, read and fill in `.github/pull_request_template.md`. Report exact commands and results, and say if the change was not tried in the running app.
- Get the human's review before each commit, push, PR or comment, and disclose AI use in the PR.
