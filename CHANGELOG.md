# Changelog

## Unreleased

- Move setup and usage instructions into `docs`, add a contribution guide, and include the linked documentation in the package.
- Open the matching usage guide section from **Help** in each module. Mock Data Generator Help links to a Storybook walkthrough for offline development and testing.
- All modules share a full-width workspace, consistent panel spacing, and responsive builder layouts.
- Expand any of the three code previews for easier review. Text zoom starts at 100% and can increase to 200%.
- Combine multiple Query Builder filters with AND or OR.
- Import and apply the generated `IGetAllOptions` type in query modules with a generated service.

## 0.6.0

- Mock Data Generator creates seeded TypeScript fixtures from registered Dataverse table schemas and saves them to `src/mocks`.
- Select text formats per mock-data column, including references, names, email addresses, and UK location fields.
- Generate fixture scenarios for typical data, missing optional values, boundary values, and complete choice coverage.
- Live Toolbox verification passed for mock fixture generation, per-column formats, and fixture scenarios.

- Default React component names and filenames from the selected Dataverse table.
- Give both builders more screen width, with wider column pickers, side-by-side code previews on larger screens, and grouped export controls.
- Use read-only CodeMirror previews with line numbers and theme-aware TypeScript and TSX highlighting.
- Include labels alongside numeric Dataverse choice values when the generated schema provides them.

## 0.5.0

- React Component Generator creates a copyable TSX table from selected columns in a registered Dataverse schema.
- Save Query Builder modules to `src/queries` and React components to `src/components`, with editable filenames and generated imports.
- Live Toolbox verification passed for React Component Generator and saving generated files from both builders.

## 0.4.0

- Query Builder generates copyable Power Apps SDK queries from registered Dataverse tables, with column selection, a filter, sorting, and a row limit.
- Live Toolbox verification passed for Query Builder.

## 0.3.0

- Schema Drift Checker compares a registered Dataverse table's generated column schema with live metadata in the matching Toolbox environment.
- Check registered Custom API operation metadata and generated request and response evidence. Check registered cloud flow identity, activation state, and Power Apps trigger. Report incomplete contract evidence as unverified.
- Compare all registered sources in a single run with progress and per-source results.
- Live Toolbox checks passed for Dataverse tables, Custom APIs, cloud flows, and **Compare all**.

## 0.2.0

### Added

- Project Inspector shows configuration validity, environment alignment, declared SDK and CLI dependencies, and generated-file readiness. Reload rechecks the selected folder after repairs.
- On startup, check Power Apps CLI installation and sign-in. Show the install or sign-in command when action is needed and offer a recheck in Project Inspector.
- Copy individual commands or the entire batch from the preview.
- Refresh and remove registered Dataverse tables, Custom APIs, and cloud flows in Data Source Explorer. Both actions preview the exact Power Apps CLI commands. Removal requires explicit confirmation.
- Project Inspector lists registered sources and the files that support each registration. It distinguishes expected files present, missing files, and registrations it cannot verify. An issues-only filter surfaces the latter two groups.
- Batch results show commands that did not run. A source registered by a failed command links to its command output, and **Preview remaining commands** excludes work that already succeeded.
- A colored Studio logo with a fader badge at larger sizes, shared by the Toolbox listing and the app header.

### Changed

- Show the target environment before confirmation, require Power Apps CLI 1.4.2 or later, and set the verified environment and organization in the Toolbox terminal session.
- Increase light-mode contrast for secondary text and controls, and make source status labels easier to read.
- Add the MIT license, Toolbox package metadata, development plan, and future roadmap. The package remains private.
- Aligned the app’s light and dark palettes with XrmTypesGen. The app follows the Toolbox setting and falls back to the system preference.
- Paginated large catalogues at 75 rows per page. Search covers the full catalogue, and selections persist across pages.
- Grouped Explorer controls by operation and source type. The header now shows the environment check, and command previews show source names alongside CLI commands.
- Improved keyboard focus when closing a preview or column inspector and after a batch completes. Disabled maintenance options now explain why they are unavailable in narrow panes.

### Fixed

- Disabled Reload while a command preview is open so it cannot silently clear the selection.
- Labeled Custom APIs found only in generated metadata as **Generated reference only**. The entry can remain after removal or incomplete generation.
- Clarified that a failed CLI command can leave partial changes in the local project.

## 0.1.0

- Initial Data Source Explorer for Power Platform Toolbox. Opens an existing Code Apps project, verifies its environment, and discovers Dataverse tables and columns, public Custom APIs, and solution-aware Power Apps cloud flows.
- Detects existing registrations, previews mixed add batches, and checks CLI availability and sign-in before execution. Confirmed commands run sequentially, stop at the first failure, and reload project state.
