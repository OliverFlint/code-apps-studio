# Code Apps Studio

Power Platform Toolbox tool for discovering, inspecting, adding, refreshing, and removing data sources in an existing Power Apps Code Apps project.

See the [changelog](CHANGELOG.md) for release history, the [development plan](docs/development-plan.md) for the next milestone, and the [roadmap](docs/roadmap.md) for future versions.

## Run locally

Requires Node.js 22.12 or later, Power Platform Toolbox Desktop 1.2.7 or later, a Dataverse connection, and an existing project containing `power.config.json`. The command runner uses the globally available Microsoft Power Apps CLI (`pa`). The scaffold was checked against CLI 1.4.2 and Toolbox SDK 1.2.8.

```sh
npm ci
npm test
npm run build
```

In Toolbox, enable **Show Debug Setting** in Settings. Open **Debug / Install by Package**, browse to this tool's root folder, and load it. Assign the primary Dataverse connection. If needed, install the CLI and sign in from a terminal that uses the same local account as Toolbox.

```sh
npm install -g @microsoft/power-apps-cli@1.4.2
pa auth login
pa auth status
```

Open the Code Apps project folder, browse the three catalogues, and select sources across them. **Columns** opens a table's metadata. **Preview commands** shows the project path, target environment, and exact commands, with options to copy them individually or together. **Confirm and run** checks for CLI 1.4.2 or later and cached sign-in, and sets the verified Toolbox environment ID and organization URL in the terminal session. Preview remains available when the host exposes file access and Dataverse but lacks terminal execution.

Large catalogues show 75 sources per page. Search covers the full catalogue, and selection persists across pages.

Choose **Refresh** or **Remove** in Data Source Explorer to work with sources already registered in the local project. Both actions support Dataverse tables, Custom APIs, and cloud flows, and use the same preview, confirmation, and stop-on-error flow as Add. Refreshing a Custom API reruns `pa app add dataverse-api` as documented by Microsoft. Removal updates local bindings and generated files. Imports that used a removed source may need updating.

Open **Project Inspector** to see the project environment, registered tables, Custom APIs, and flows, and the local files behind each entry. Each registration shows **Expected files present**, **Files missing**, or **Unable to verify** when local metadata cannot identify all expected paths. **Show issues only** displays sources with missing files or incomplete evidence. The inspector checks file presence without running the CLI.

The **Project readiness** summary checks `power.config.json`, compares the project and Toolbox environments, and summarizes the registered source files. It reads `package.json` to show the declared Power Apps SDK and any project-local CLI dependency, including their version specifiers. Configuration and environment findings remain visible when the source inventory is unavailable. After fixing a file, use **Reload** to check the same folder again.

Open **Mock Data Generator**, select a registered Dataverse table and its columns, then set a row count and seed. Use **Column formats** to choose references, names, email addresses, or UK location fields for selected text columns. Names and emails agree within a row, as do cities, counties, countries, and postcodes. The same inputs produce the same synthetic rows. Single-choice values come from the generated schema, and the primary ID is included when the schema identifies it. **Save fixture** writes a TypeScript module exporting `mockRows` to `src/mocks`. The generator reads local schema files without retrieving Dataverse records.

Choose a fixture **Scenario** to generate typical rows, include missing optional values, exercise boundary values, or cover every code in selected choice columns. The All choices scenario reports the minimum row count it needs.

## How it works

Open **Schema Drift Checker** and select **Compare schema** for the chosen source or **Compare all** for every registered source. The batch checks sources one at a time, reports failures alongside successful comparisons, and stops if the Toolbox connection changes. Each result names its local evidence and the report identifies the Toolbox environment.

- Dataverse tables show missing columns, type differences, and columns found only in Dataverse. Dataverse-only columns are informational because the generated schema may cover a subset of the table.
- Custom APIs compare the generated operation and the request and response details that the Swagger exposes. Bound request parameters and responses represented only by a type reference are reported as unverified.
- Cloud flows check whether the registered flow can be found, whether it is inactive, and whether it has a Power Apps trigger. Flow inputs and outputs are reported as unverified.

The comparison is read-only. Use Data Source Explorer to review and run a refresh.

Open **Query Builder** and choose a registered Dataverse table. Select scalar columns from its generated schema, set a row limit, and optionally add a filter and sort order. **Copy query** copies the TypeScript module. When Studio finds the generated service, the module includes its relative import and an exported `runQuery` function. Query Builder reads local project files and leaves query execution to your Code App.

Open **React Component Generator**, choose a registered Dataverse table, and select the columns to display. Name the component and select **Copy component** to copy the TSX. Pass the component your rows and a `getRowKey` function, such as one that returns the Dataverse primary ID.

Edit **File name** to customize the export name. **Save query** writes the preview to `src/queries` as a `.ts` file. **Save component** writes it to `src/components` as a `.tsx` file. Studio creates the folder if needed and adds a numeric suffix if the filename already exists.

Code Apps Studio checks CLI availability and sign-in when it opens. If Toolbox cannot find `pa`, Studio shows the install command. If the CLI is signed out, Studio shows `pa auth login`. Use **Recheck Power Apps CLI** in Project Inspector after resolving either issue. The command runner checks the 1.4.2 minimum and sign-in again before executing a batch.

- `src/core` parses the project, compares Power Platform environment IDs, detects existing bindings, builds allowlisted commands, and rechecks project and connection state before execution.
- `src/adapters/pptb.ts` uses the Toolbox SDK for folder selection, file reads, Dataverse metadata and queries, and terminal execution.
- `src/ui` contains the React explorer. Selection persists across source types. The batch stops on the first failed command, preserves earlier successes, and rereads the project afterward.
- `tests` covers registration detection, environment checks, CLI command construction, stale previews, flow eligibility, pagination and partial execution with a mocked Toolbox host.

Existing-source detection uses native Dataverse entries under `databaseReferences`, generated Dataverse operation schemas in `.power/schemas/dataverse`, and workflow IDs under `connectionReferences`. A hidden binding generated for an operation does not count as an explicitly added table. Flow discovery uses Dataverse cloud workflow records and the same Power Apps trigger and resource-ID rules as the checked Microsoft CLI. Custom API discovery includes public custom operations. The CLI independently enforces the signed-in user's permissions and generates the files.

This private package uses the local Debug loader.

An authenticated smoke test in Toolbox Insider 1.2.9 with `pa` 1.4.2 verified discovery, environment matching and mismatch blocking, duplicate detection, and a mixed table, Custom API, and flow batch against a disposable project in a development environment. Preview left the project files untouched, and all three additions appeared as registered after reload.

A separate three-command run introduced a local file conflict after flow service generation. The flow remained registered after reload, the Custom API remained unregistered, and the Currency table command was never attempted. The Toolbox terminal and command results showed the API error. Terminal excerpt with the local path omitted:

```text
Flow added successfully.
pa app add dataverse-api --api-name msdyn_ActivateWorkflow
EISDIR: illegal operation on a directory, open '…/msdyn_ActivateWorkflow.Schema.json'
```

In an earlier run, a schema read error occurred after the CLI wrote a flow config reference and schema, before it generated the model and service. The explorer labels this state **Registered after failure** and links to the command output during the open project session. Inspect local file changes before using that source. **Preview remaining commands** reviews failed and unattempted sources that are still unregistered.

Live Toolbox testing also covered Refresh and Remove.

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

## References

- [Toolbox development guide](https://docs.powerplatformtoolbox.com/tool-development)
- [Toolbox API reference](https://docs.powerplatformtoolbox.com/tool-development/api-reference)
- [Toolbox local installation](https://docs.powerplatformtoolbox.com/tool-installation)
- [Microsoft Power Apps CLI command reference](https://learn.microsoft.com/en-us/power-apps/developer/code-apps/reference/cli)
- [Microsoft flow requirements for Code Apps](https://learn.microsoft.com/en-us/power-apps/developer/code-apps/how-to/add-flows)
