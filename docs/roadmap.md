# Code Apps Studio roadmap

This roadmap comes from the original design handoff. Versions describe the intended order of work and can change as the tool develops.

| Version | Planned focus | Purpose |
| --- | --- | --- |
| v0.1 | Data Source Explorer | Discover and configure Power Platform data sources in an existing Code Apps project. Tested private baseline. |
| v0.2 | Project Checker | Validate the local project and its configuration. Start with read-only readiness checks in Project Inspector. |
| v0.3 | Schema Drift Checker | Identify changes to the underlying Dataverse schema. |
| v0.4 | Query Builder | Generate queries for the Code Apps SDK. |
| v0.5 | React Component Generator | Generate React components from metadata. |
| v0.6 | Mock Data Generator | Generate data for offline development and testing. |
| v0.7 | AI Context Generator | Generate environment-specific context for coding agents. |
| v0.8 | Code Apps Inspector | Inspect deployed Code Apps. |
| v0.9 | ALM and deployment readiness | Check deployment readiness and solution dependencies. |
| v1.0 | Integrated development toolkit | Bring the Code Apps development lifecycle tools together in Studio. |

The handoff also identified three capabilities without a target version.

- **Security Analyzer** reviews application security and access.
- **Diagnostics Explorer** investigates application errors and telemetry.
- **Environment Comparator** compares resources across environments.

See the [development plan](development-plan.md) for the scope, implementation order, and acceptance criteria for the first Project Checker milestone.
