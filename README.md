# Code Apps Studio

Code Apps Studio is a Power Platform Toolbox tool for working with existing Power Apps Code Apps projects. It uses the Microsoft Power Apps CLI for data-source changes and the Toolbox connection to inspect Dataverse metadata.

- Discover, add, refresh, and remove Dataverse tables, Custom APIs, and cloud flows.
- Inspect project readiness and compare registered data sources with live metadata.
- Generate TypeScript queries, React tables, and seeded mock data for development and testing.

## Documentation

- [Usage guide](docs/usage.md) covers local setup, each tool, and an offline development and testing walkthrough.
- [Technical notes](docs/technical-notes.md) record how Studio works and what was verified in live Toolbox.
- [Contributing](CONTRIBUTING.md) covers local checks, live testing, and pull requests.
- [Changelog](CHANGELOG.md), [development plan](docs/development-plan.md), and [roadmap](docs/roadmap.md) track releases and planned work.

## What this tool changes

- Save query and Save component write the preview to a new file under `src/queries` or `src/components` in the selected project, creating the folder if needed.
- Save fixture writes a new synthetic TypeScript fixture under `src/mocks`, creating the folder if needed.
- Add registers selected sources in the local Code Apps project and generates the corresponding source files.
- Refresh regenerates files for selected registrations. A Custom API refresh reruns its add command.
- Remove deletes selected registrations and their generated artifacts. Project imports that reference them may need updating.

The CLI can update `power.config.json`, source schemas, and generated models, services, and metadata in the selected project. Confirmed commands can leave partial local changes if a batch fails. The tool has no automatic rollback. Commit or back up your project before running a batch.

## Data handling

Studio reads project files locally and uses the Toolbox Dataverse connection for discovery. Confirmed commands run Microsoft’s Power Apps CLI under its own authentication context. Studio has no publisher-controlled service or telemetry.

## AI Assistance

Parts of Code Apps Studio were developed with Codex assistance.
