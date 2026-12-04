# Code Apps Studio

Power Platform Toolbox tool for adding and inspecting data sources in an existing Power Apps Code Apps project.

See the [changelog](CHANGELOG.md) for release history and upcoming changes.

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

Open the Code Apps project folder, browse the three catalogues, and select sources across them. **Columns** opens a table's metadata. **Preview commands** shows the project path and exact commands. **Confirm and run** checks CLI availability and cached sign-in in the Toolbox terminal before starting the batch. Preview remains available when the host exposes file access and Dataverse but lacks terminal execution.

Large catalogues show 75 sources per page. Search covers the full catalogue, and selection persists across pages.

Choose **Refresh** or **Remove** in Data Source Explorer to work with sources already registered in the local project. Both actions support Dataverse tables, Custom APIs, and cloud flows, and use the same preview, confirmation, and stop-on-error flow as Add. Refreshing a Custom API reruns `pa app add dataverse-api` as documented by Microsoft. Removal updates local bindings and generated files. Imports that used a removed source may need updating.

Open **Project Inspector** to see the project environment, registered tables, Custom APIs, and flows, and the local files behind each entry. Each registration shows **Expected files present**, **Files missing**, or **Unable to verify** when local metadata cannot identify all expected paths. **Show issues only** displays sources with missing files or incomplete evidence. The inspector checks file presence without running the CLI.

## How it works

- `src/core` parses the project, compares Power Platform environment IDs, detects existing bindings, builds allowlisted commands, and rechecks project and connection state before execution.
- `src/adapters/pptb.ts` uses the Toolbox SDK for folder selection, file reads, Dataverse metadata and queries, and terminal execution.
- `src/ui` contains the React explorer. Selection persists across source types. The batch stops on the first failed command, preserves earlier successes, and rereads the project afterward.
- `tests` covers registration detection, environment checks, CLI command construction, stale previews, flow eligibility, pagination and partial execution with a mocked Toolbox host.

Existing-source detection uses native Dataverse entries under `databaseReferences`, generated Dataverse operation schemas in `.power/schemas/dataverse`, and workflow IDs under `connectionReferences`. A hidden binding generated for an operation does not count as an explicitly added table. Flow discovery uses Dataverse cloud workflow records and the same Power Apps trigger and resource-ID rules as the checked Microsoft CLI. Custom API discovery includes public custom operations. The CLI independently enforces the signed-in user's permissions and generates the files.

This private scaffold uses the local Debug loader. A marketplace package would require owner, licensing, and repository metadata.

An authenticated smoke test in Toolbox Insider 1.2.9 with `pa` 1.4.2 verified discovery, environment matching and mismatch blocking, duplicate detection, and a mixed table, Custom API, and flow batch against a disposable project in a development environment. Preview left the project files untouched, and all three additions appeared as registered after reload.

A separate three-command run introduced a local file conflict after flow service generation. The flow remained registered after reload, the Custom API remained unregistered, and the Currency table command was never attempted. The Toolbox terminal and command results showed the API error. Terminal excerpt with the local path omitted:

```text
Flow added successfully.
pa app add dataverse-api --api-name msdyn_ActivateWorkflow
EISDIR: illegal operation on a directory, open '…/msdyn_ActivateWorkflow.Schema.json'
```

In an earlier run, a schema read error occurred after the CLI wrote a flow config reference and schema, before it generated the model and service. The explorer labels this state **Registered after failure** and links to the command output during the open project session. Inspect local file changes before using that source. **Preview remaining commands** reviews failed and unattempted sources that are still unregistered.

## References

- [Toolbox development guide](https://docs.powerplatformtoolbox.com/tool-development)
- [Toolbox API reference](https://docs.powerplatformtoolbox.com/tool-development/api-reference)
- [Toolbox local installation](https://docs.powerplatformtoolbox.com/tool-installation)
- [Microsoft Power Apps CLI command reference](https://learn.microsoft.com/en-us/power-apps/developer/code-apps/reference/cli)
- [Microsoft flow requirements for Code Apps](https://learn.microsoft.com/en-us/power-apps/developer/code-apps/how-to/add-flows)
