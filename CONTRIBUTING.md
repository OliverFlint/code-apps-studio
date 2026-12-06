# Contributing to Code Apps Studio

Use the [roadmap](docs/roadmap.md) and [development plan](docs/development-plan.md) to see what is planned. If you report a bug, include the affected workflow, steps to reproduce it, expected and actual behavior, and the Toolbox and Power Apps CLI versions when relevant. Use a sample or disposable project and remove credentials and tenant-specific details from logs and screenshots.

## Set up and run checks

Use Node.js 22.12 or later. The [usage guide](docs/usage.md#run-locally) explains how to load a local build in Power Platform Toolbox and configure the CLI.

```sh
npm ci
npm test
npm run build
npm run validate
```

The build includes TypeScript checking. The Toolbox validator checks the package manifest. For workflows that depend on Toolbox, Dataverse, or the CLI, test the affected path in live Toolbox with a disposable Code Apps project. For UI changes, check light and dark themes and a narrow window where relevant.

## Make a change

- Keep project parsing and generation in `src/core`, Toolbox API access in `src/adapters`, and React views in `src/ui`.
- Reuse the Toolbox APIs for project file operations and Dataverse access. Preserve the environment checks and confirmation flow when changing how Studio runs CLI commands.
- Add or update focused tests for changed behavior when existing coverage misses it. Use synthetic fixtures for test data.
- Update the [usage guide](docs/usage.md) for workflow changes and the [changelog](CHANGELOG.md) for user-visible changes.

## Open a pull request

Describe what changed and why. List the checks you ran and record any verification that still needs a live Toolbox environment. For changes that generate or modify project files, name the affected files or directories. Include screenshots for visible changes where they help reviewers verify the result.

Code Apps Studio is licensed under the [MIT license](LICENSE).
