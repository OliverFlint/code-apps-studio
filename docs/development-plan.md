# Code Apps Studio development plan

## v0.1 baseline

Data Source Explorer supports discovery, command preview, and confirmed Add, Refresh, and Remove operations for Dataverse tables, Custom APIs, and cloud flows. Project Inspector reports the local file evidence for registered sources.

The maintainer confirmed that the live Toolbox tests passed, including Refresh, Remove, and the revised command preview and CLI preflight. The build and Toolbox manifest validation also passed. v0.1 stays a private baseline and will be distributed locally as needed.

## v0.2 Project Checker

Extend the existing Project Inspector with a read-only readiness summary. A developer should be able to open a project, see which checks need attention, and follow the evidence to the affected file or setting.

| Check | First milestone |
| --- | --- |
| Project configuration | Report whether `power.config.json` is readable and valid. Identify missing or invalid values the existing parser requires. |
| Environment alignment | Compare the project's environment ID with the active Toolbox connection. Distinguish a verified match, a mismatch, a disconnected host, and an environment that could not be verified. |
| Registered data sources | Reuse the Inspector's file checks for tables, Custom APIs, and flows. Preserve the distinction between missing files and registrations with insufficient evidence. |

### Implementation order

1. Reuse the project parser, environment comparison, and Inspector evidence checks. Make configuration and environment findings visible even when an invalid project prevents a source inventory.
2. Add the readiness summary to Project Inspector. Retain the existing per-source evidence and issues-only filter. Explain what the developer can check next for each finding.
3. Recalculate findings on project reload and connection changes. Keep local file checks available when a Toolbox connection is unavailable, where the host supports file access.
4. Verify with automated tests for valid and invalid configuration, matching and mismatched environments, missing generated files, and incomplete evidence. Run the build and Toolbox validator, then check the result in both Toolbox themes with a representative development project.

### Acceptance criteria

- A valid project with a matching environment shows its configuration and environment checks as passing.
- Missing or invalid configuration, an environment mismatch, and an unavailable connection have distinct messages.
- A finding identifies its supporting file or environment information where available. Unknown evidence stays visible as unverified.
- Reload reflects repaired files or configuration, and a connection change refreshes environment alignment.
- Opening or running Project Checker performs reads only. It leaves the existing Data Source Explorer command workflow intact.

### Follow-on work

Review dependency and CLI readiness checks after the first milestone. Keep schema drift analysis for v0.3. Automated repairs, deployment checks, and marketplace submission are outside this milestone.
