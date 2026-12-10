# Code Apps Studio roadmap

This roadmap follows the original design handoff. The versions through v0.6 describe private baselines. Later versions describe intended outcomes and can change as the tool develops.

## Private baselines

### v0.1 — Data Source Explorer

Connect an existing Code App project to the Dataverse tables, Custom APIs, and cloud flows it needs. Browse available sources, inspect table columns, and see which sources are already registered. Review the exact Power Apps CLI commands before adding sources to the project.

### v0.2 — Project Checker

Find configuration and tooling problems before they interrupt development. Project Inspector checks whether `power.config.json` is valid, whether the project matches the active Toolbox environment, which Power Apps dependencies are declared, and whether registered sources have the expected generated files. Studio also checks CLI installation and sign-in, and shows the relevant command if either needs attention. [Project Checker development plan](development-plan.md)

### v0.3 — Schema Drift Checker

Decide which registered sources may need refreshing after a change in Dataverse. Compare one source or all registrations against the matching environment, then review the local and live evidence for each finding. The checker covers table columns and types, Custom API details available in the generated schema, and cloud flow identity, activation, and Power Apps trigger availability. It identifies checks that lack enough evidence to reach a conclusion.

### v0.4 — Query Builder

Build a starting point for reading Dataverse records in a Code App. Select fields from a registered table, set a filter, choose a sort order, and limit the result count. Preview and copy the TypeScript query for use with the generated service.

### v0.5 — React Component Generator

Get from a registered table schema to a usable React view. Select the fields to display and generate a typed TSX table that takes rows and a stable row key from the app. Save the component and query into their project folders with the imports Studio can identify, then connect them in your Code App.

### v0.6 — Mock Data Generator

Develop and test components using reproducible synthetic data from the local schema. Choose fields, a seed, and formats such as names or UK postcodes. Generate fixtures with typical values, missing optional fields, boundary values, or every available choice code. Use the saved TypeScript rows in generated components or Storybook without a Dataverse connection. [Mock Data Generator usage](usage.md#mock-data-generator)

## Planned milestones

### v0.7 — AI Context Generator

Give a coding agent the facts it needs to work on an existing Code App. Generate a reviewable context document with relevant project structure, registered source names, and selected schema details. The goal is to let developers share enough information for an agent to use the right services and fields while controlling which project and environment details they include.

### v0.8 — Code Apps Inspector

Help developers locate and understand a deployed Code App in the connected Power Platform environment. The initial goal is to identify the deployed app and summarize the application metadata and solution associations available through supported APIs. Where a local app can be matched to a deployment, show the identifiers that support the match.

### v0.9 — ALM and deployment readiness

Surface deployment issues while there is time to resolve them. Check the app's solution membership and the connection references, environment variables, and other dependencies it needs in a target environment. Summarize what is ready, what needs attention, and which checks require more evidence so the developer can decide whether to proceed.

### v1.0 — Integrated development toolkit

Make the individual modules work as a coherent Code Apps workflow. A developer should be able to open a project, check its readiness, configure sources, generate and test code, inspect the deployed app, and review deployment dependencies from one workspace. Consistent project context, clear handoffs between modules, and documentation for the full workflow are the goals for this release.

## Capabilities without a target version

- **Security Analyzer** reviews application security and access.
- **Diagnostics Explorer** investigates application errors and telemetry.
- **Environment Comparator** compares resources across environments.

See the [changelog](../CHANGELOG.md) for the exact features delivered in each release.
