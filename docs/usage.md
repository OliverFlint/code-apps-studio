# Code Apps Studio usage guide

Select **Open folder** and choose the Code App folder that contains `power.config.json`. Use **Reload** after changing the project's configuration or generated files.

In Query Builder, React Component Generator, and Mock Data Generator, select **Expand preview** to review generated code in a larger window. Set **Text zoom** to enlarge the code and press Escape to return to the builder.

## Data Source Explorer

Add, refresh, or remove Dataverse tables, Custom APIs, and cloud flows in the open project.

1. Choose **Add**, **Refresh**, or **Remove**.
2. Choose **Tables**, **Custom APIs**, or **Cloud flows** and select the sources you want. Search covers the entire catalogue, and selections carry across pages. For a table, select **Columns** to inspect its metadata.
3. Select **Preview commands**. Check the project folder, target environment, and affected sources.
4. Select **Confirm and run** or **Confirm removal**. Use **Copy command** or **Copy all commands** if you want to run the commands in your own terminal from the project folder.

Removal deletes local bindings and generated files. Imports that refer to them may need updating. Back up or commit project changes before running a batch.

A batch stops at the first failed command. If a source shows **Registered after failure**, open its command result and check the local files for partial changes. **Preview remaining commands** shows the work Studio can still retry.

## Project Inspector

Check project readiness and find the files behind each registered source.

- **Project configuration** checks `power.config.json`. If a check fails, fix the file and select **Reload**.
- **Environment alignment** compares the project with the active Toolbox connection. If they differ, switch to the correct connection or open the matching project.
- **Code Apps dependencies** shows the Power Apps SDK and any project-local CLI dependency declared in `package.json`.
- **Registered source files** shows which expected generated files are present or missing. **Unable to verify** means the project has too little information to identify all expected files.

Select **Show issues only** to narrow the list, then expand a source to see its file evidence. If Studio shows a CLI installation or sign-in prompt, follow the displayed command and select **Recheck Power Apps CLI**.

## Schema Drift Checker

Compare registered sources with live Dataverse metadata. Connect Toolbox to the environment used by the open project first.

1. Choose a source and select **Compare schema**, or select **Compare all** to check every registered source.
2. Read the local and Dataverse evidence for each finding. A connection change stops the comparison.

- For **tables**, review columns missing from Dataverse and type changes. Dataverse-only columns are informational because the generated schema can cover a subset of a table.
- For **Custom APIs**, review the operation and the request or response details that the generated schema provides.
- For **cloud flows**, check that the flow exists, is active, and has a Power Apps trigger. Input and output contracts are unverified.

If you decide to update a source, use **Refresh** in Data Source Explorer to preview the changes.

## Query Builder

Generate a TypeScript query for a registered Dataverse table.

1. Choose a table and select the columns to return.
2. Set the **Row limit**. Select **Add filter** for each condition, then choose its column, operator, and value. Use **Match all (AND)** or **Match any (OR)** to combine conditions. Use **Sort column** to order the results.
3. Review the TypeScript preview. When the generated service is available, the module imports it, types the options as `IGetAllOptions`, and exports `runQuery()`. Picklist fields can include a label from the generated schema alongside the numeric value.
4. Select **Copy query** or enter a **File name** and select **Save query**. Saved queries go to `src/queries`. The service import is relative to that folder.

If the service file is missing, the preview exports the query options for you to pass to the generated service once it is available. Run the query from your Code App.

## React Component Generator

Create a React table for displaying records from a registered Dataverse table.

1. Choose a table and select the columns to display.
2. Edit **Component name** if needed. The default comes from the table name.
3. Review the TSX preview. Select **Copy component** or enter a **File name** and select **Save component** to write the file to `src/components`.

Pass your rows and a `getRowKey` function to the component. Use a stable unique value such as the Dataverse primary ID. You can use rows from a query or from Mock Data Generator.

## Mock Data Generator

Create synthetic rows for offline development or testing.

1. Choose a registered Dataverse table and select columns to include.
2. Set the **Row count** and **Seed**. Using the same inputs produces the same rows.
3. Set a **Scenario** and, for text columns, choose **Column formats** such as reference, names, email, or UK location fields.
4. Select **Copy fixture** or enter a **File name** and select **Save fixture** to write a TypeScript module exporting `mockRows` to `src/mocks`.

Use **Missing values** to test optional fields, **Boundary values** to test edge cases, or **All choices** to test every code in the selected choice columns. Studio shows the minimum row count for **All choices** if needed. When available, the primary ID is included as a stable row key.

See the [Storybook walkthrough](#storybook-walkthrough) for an offline table preview and component tests that use a saved fixture.

## Run locally

For a local build, use Node.js 22.12 or later and Power Platform Toolbox Desktop 1.2.7 or later.

```sh
npm ci
npm test
npm run build
```

Enable **Show Debug Setting** in Toolbox Settings. Open **Debug / Install by Package**, select the Studio repository folder, and assign the primary Dataverse connection.

To run data-source commands, install Microsoft Power Apps CLI 1.4.2 or later and sign in from a terminal under the same local account as Toolbox.

```sh
npm install --global @microsoft/power-apps-cli
pa auth login
pa auth status
```

## Storybook walkthrough

In React Component Generator and Mock Data Generator, choose the **Account** table and select `name` and `accountcategorycode`. Save the component as `src/components/AccountTable.tsx`. Save the fixture as `src/mocks/account-mock.ts` with **All choices**, 10 rows, and seed 42. The fixture includes `accountid` so React can use it as a stable key.

In a React and Vite Code App, use the existing Storybook setup or run the following from the Code App root. Choose the testing setup if you want to run stories in CI. [Storybook for React with Vite](https://storybook.js.org/docs/get-started/frameworks/react-vite)

```sh
npm create storybook@latest
```

Create `src/components/AccountTable.stories.tsx` alongside the generated component. The stories render the fixture and the empty state without initializing the Power Apps SDK or connecting to Dataverse.

```tsx
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { AccountTable } from './AccountTable';
import { mockRows } from '../mocks/account-mock';

function AccountsExample({ rows }: { rows: typeof mockRows }) {
  return <AccountTable rows={rows} getRowKey={row => row.accountid} />;
}

const meta = {
  title: 'Code Apps/Accounts',
  component: AccountsExample,
} satisfies Meta<typeof AccountsExample>;
export default meta;

type Story = StoryObj<typeof meta>;

export const WithFixtures: Story = {
  args: { rows: mockRows },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('row')).toHaveLength(mockRows.length + 1);
  },
};

export const Empty: Story = {
  args: { rows: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('cell', { name: 'No records.' })).toBeVisible();
  },
};
```

Run `npm run storybook` and open **Code Apps → Accounts**. The play functions check the rendered row count and empty-state message. For headless runs, use the Storybook Vitest addon. To check how the table displays blank cells, generate another fixture with **Missing values** and add a story for it. [Storybook play functions](https://storybook.js.org/docs/writing-stories/play-function) · [Storybook Vitest addon](https://storybook.js.org/docs/writing-tests/integrations/vitest-addon/)

## References

- [Toolbox development guide](https://docs.powerplatformtoolbox.com/tool-development)
- [Toolbox API reference](https://docs.powerplatformtoolbox.com/tool-development/api-reference)
- [Toolbox local installation](https://docs.powerplatformtoolbox.com/tool-installation)
- [Microsoft Power Apps CLI command reference](https://learn.microsoft.com/en-us/power-apps/developer/code-apps/reference/cli)
- [Microsoft flow requirements for Code Apps](https://learn.microsoft.com/en-us/power-apps/developer/code-apps/how-to/add-flows)
