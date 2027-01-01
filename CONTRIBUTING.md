# Contributing to the CEA GUI

Thanks for taking the time to contribute! This guide covers the interface. Simulations, databases and the backend API live in the [CityEnergyAnalyst](https://github.com/architecture-building-systems/CityEnergyAnalyst) repository, called "core" below.

## Before you start

- **Open an issue first** (or comment on an existing one) for anything beyond a small fix: https://github.com/architecture-building-systems/CityEnergyAnalyst-GUI/issues/new/choose
- Set up the project with [Yarn](https://yarnpkg.com/), as described in the [README](README.md):
  ```bash
  corepack enable
  yarn
  ```
- The web version needs a running CEA backend. From a core checkout, run `pixi run cea dashboard`, then run `yarn dev` here.

## Making a change

1. **Branch from `master`**, and keep the branch to one thing.
2. **Never commit secrets** or build output.
3. **Change `yarn.lock` only** when you mean to change a dependency.
4. **Run the checks** before opening a PR:

   ```bash
   yarn test
   yarn lint
   yarn build
   ```

   `yarn lint:fix` fixes formatting and some lint errors. Review what it changed before committing.

   Lint errors from before the check existed are listed in `eslint-suppressions.json`, so only new ones fail. If you fix a listed error, run `yarn lint --prune-suppressions` and commit the updated file.

5. **Try the change in the running app.** The same code runs on the web and on the desktop, so check both if it touches files, sign-in or anything in `electron/`.

For general advice on commits and keeping a branch up to date, see [core's contributing guide](https://github.com/architecture-building-systems/CityEnergyAnalyst/blob/master/CONTRIBUTING.md#making-a-change).

## Changes that also need the backend

Open one PR in each repository and link them to each other. In the GUI PR, say:

- which one has to be merged first, or that the order does not matter
- what happens when the GUI runs with a backend that does not have the change

## Opening a pull request

- Write a title that describes the change, such as `Show missing input files in the tool form`. PRs are squash-merged, so it becomes the commit message on `master`.
- Fill in the [PR template](.github/pull_request_template.md), with screenshots for visible changes.
- Link the issue it resolves (e.g. "Fixes #123").

## Using AI tools

You may use AI coding assistants under the same policy as core: [Using AI tools](https://github.com/architecture-building-systems/CityEnergyAnalyst/blob/master/CONTRIBUTING.md#using-ai-tools). In short, understand every line, test it yourself, review anything an agent commits or posts, and say in the PR which tool you used and for what.

## Questions

- Documentation: https://city-energy-analyst.readthedocs.io/en/latest/index.html
- Discussions: https://github.com/architecture-building-systems/CityEnergyAnalyst/discussions
- Contact: https://www.cityenergyanalyst.com/contact
