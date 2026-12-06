# Technical notes

## Implementation

- `src/core` parses the project, compares Power Platform environment IDs, detects existing bindings, builds allowlisted commands, and rechecks project and connection state before execution.
- `src/adapters/pptb.ts` uses the Toolbox SDK for folder selection, file reads, Dataverse metadata and queries, and terminal execution.
- `src/ui` contains the React explorer. Selection persists across source types. The batch stops on the first failed command, preserves earlier successes, and rereads the project afterward.
- `tests` covers registration detection, environment checks, CLI command construction, stale previews, flow eligibility, pagination and partial execution with a mocked Toolbox host.

Existing-source detection uses native Dataverse entries under `databaseReferences`, generated Dataverse operation schemas in `.power/schemas/dataverse`, and workflow IDs under `connectionReferences`. A hidden binding generated for an operation does not count as an explicitly added table. Flow discovery uses Dataverse cloud workflow records and the same Power Apps trigger and resource-ID rules as the checked Microsoft CLI. Custom API discovery includes public custom operations. The CLI independently enforces the signed-in user's permissions and generates the files.

## Live verification

An authenticated smoke test in Toolbox Insider 1.2.9 with `pa` 1.4.2 verified discovery, environment matching and mismatch blocking, duplicate detection, and a mixed table, Custom API, and flow batch against a disposable project in a development environment. Preview left the project files untouched, and all three additions appeared as registered after reload.

A separate three-command run introduced a local file conflict after flow service generation. The flow remained registered after reload, the Custom API remained unregistered, and the Currency table command was never attempted. The Toolbox terminal and command results showed the API error. Terminal excerpt with the local path omitted:

```text
Flow added successfully.
pa app add dataverse-api --api-name msdyn_ActivateWorkflow
EISDIR: illegal operation on a directory, open '…/msdyn_ActivateWorkflow.Schema.json'
```

In an earlier run, a schema read error occurred after the CLI wrote a flow config reference and schema, before it generated the model and service. The explorer labels this state **Registered after failure** and links to the command output during the open project session. Inspect local file changes before using that source. **Preview remaining commands** reviews failed and unattempted sources that are still unregistered.

Live Toolbox testing also covered Refresh and Remove.
