# Changelog

## Unreleased

### Added

- Refresh and remove registered Dataverse tables, Custom APIs, and cloud flows in Data Source Explorer. Both actions preview the exact Power Apps CLI commands. Removal requires explicit confirmation.
- Project Inspector lists registered sources and the files that support each registration. It distinguishes expected files present, missing files, and registrations it cannot verify. An issues-only filter surfaces the latter two groups.
- Batch results show commands that did not run. A source registered by a failed command links to its command output, and **Preview remaining commands** excludes work that already succeeded.
- A colored Studio logo with a fader badge at larger sizes, shared by the Toolbox listing and the app header.

### Changed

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
