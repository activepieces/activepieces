import { expect, mergeTests } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { e2eApi, E2eSession } from '../../fixtures/api';
import { test as allItemsTest } from '../../fixtures/all-items';
import { e2eFlows } from '../../fixtures/flows';
import { test as flowsListTest } from '../../fixtures/flows-list';
import { test as listResponseTest } from '../../fixtures/list-response';
import webhookEcho from '../../fixtures/templates/webhook-echo.json';
import { AllItemsPage } from '../../pages/all-items.page';
import { BuilderPage } from '../../pages/builder.page';

const test = mergeTests(listResponseTest, flowsListTest, allItemsTest);

test.describe('All items › workflows', { tag: ['@feature:all-items', '@surface'] }, () => {
  test.describe.configure({ timeout: 90_000 });

  test('sidebar opens the all-flows and all-tables pages', async ({ page }) => {
    const allItemsPage = new AllItemsPage(page);
    await page.goto('/automations');

    await allItemsPage.openFromSidebar('Workflows');
    await allItemsPage.expectFlowsPage();
    await allItemsPage.expectSidebarLinkActive('Workflows');

    await allItemsPage.openFromSidebar('Tables');
    await allItemsPage.expectTablesPage();
    await allItemsPage.expectSidebarLinkActive('Tables');
  });

  test('all flows search, filters and pagination', async ({ page, flowsList }) => {
    const prefix = flowsList.newPrefix();
    const [, published] = await Promise.all([
      flowsList.seedFlows({ prefix, count: DRAFT_COUNT, publish: false }),
      flowsList.seedFlows({ prefix, count: PUBLISHED_COUNT, publish: true }),
    ]);
    const publishedNames = published.map((flow) => flow.flowName);
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitFlows();

    await test.step('Search by the spec prefix and page through the rows', async () => {
      await allItemsPage.search(prefix);
      await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(PAGE_SIZE);
      await allItemsPage.expectTabCounts({ all: DRAFT_COUNT + PUBLISHED_COUNT, on: PUBLISHED_COUNT, drafts: DRAFT_COUNT });

      await allItemsPage.nextPage();
      await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(DRAFT_COUNT + PUBLISHED_COUNT - PAGE_SIZE);

      await allItemsPage.previousPage();
      await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(PAGE_SIZE);
    });

    await test.step('The On and Drafts tabs split the rows, and a tab starts again on page 1', async () => {
      await allItemsPage.nextPage();
      await allItemsPage.selectTab('on');
      await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(PUBLISHED_COUNT);
      for (const name of publishedNames) {
        await expect(allItemsPage.row(name)).toBeVisible();
      }

      await allItemsPage.selectTab('drafts');
      await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(DRAFT_COUNT);
      for (const name of publishedNames) {
        await expect(allItemsPage.row(name)).toBeHidden();
      }
    });

    await test.step('A search by one full name leaves that flow', async () => {
      await allItemsPage.selectTab('all');
      await allItemsPage.search(publishedNames[0]);
      await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(1);
      await expect(allItemsPage.row(publishedNames[0])).toBeVisible();
      await allItemsPage.expectTabCounts({ all: 1, on: 1, drafts: 0 });
    });
  });

  test('all flows switches between table and cards', async ({ page, flowsList }) => {
    const [{ flowId, flowName }] = await flowsList.seedFlows({ prefix: flowsList.newPrefix(), count: 1, publish: false });
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitFlows();
    await allItemsPage.search(flowName);

    await expect(allItemsPage.viewButton('table')).toHaveAttribute('aria-pressed', 'true');
    await expect(allItemsPage.row(flowName)).toBeVisible();
    await expect(allItemsPage.card(flowName)).toBeHidden();

    await allItemsPage.switchView('cards');
    await expect(allItemsPage.card(flowName)).toBeVisible();
    await expect(allItemsPage.row(flowName)).toBeHidden();
    await expect(allItemsPage.table()).toBeHidden();
    await expect(allItemsPage.searchInput()).toHaveValue(flowName);

    await allItemsPage.switchView('table');
    await expect(allItemsPage.row(flowName)).toBeVisible();
    await expect(allItemsPage.card(flowName)).toBeHidden();

    await allItemsPage.switchView('cards');
    await allItemsPage.openCard(flowName);
    await expect(page).toHaveURL(new RegExp(`/flows/${flowId}`));
    await expect(new BuilderPage(page).step('trigger')).toBeVisible();
  });

  test('all flows renames a flow from its card menu', async ({ page, flowsList }) => {
    const [{ flowName }] = await flowsList.seedFlows({ prefix: flowsList.newPrefix(), count: 1, publish: false });
    const renamed = `${flowName} renamed`;
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitFlows();
    await allItemsPage.search(flowName);
    await allItemsPage.switchView('cards');

    await allItemsPage.renameCard({ from: flowName, to: renamed });
    await expect(allItemsPage.card(renamed)).toBeVisible();

    await page.reload();
    await allItemsPage.search(renamed);
    await expect(allItemsPage.row(renamed)).toBeVisible();
  });

  test('all flows toggles a flow from the list', async ({ page, request, session, flowsList }) => {
    const prefix = flowsList.newPrefix();
    const [[live], [draft]] = await Promise.all([
      flowsList.seedFlows({ prefix, count: 1, publish: true }),
      flowsList.seedFlows({ prefix, count: 1, publish: false }),
    ]);
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitFlows();
    await allItemsPage.search(prefix);

    await expect(allItemsPage.flowSwitch(live.flowName)).toBeChecked();
    await expect(allItemsPage.flowSwitch(draft.flowName), 'A flow that was never published cannot be switched on').toBeDisabled();

    await allItemsPage.toggleFlow(live.flowName);
    await expect(allItemsPage.flowSwitch(live.flowName)).not.toBeChecked();
    await expect.poll(() => readFlow({ request, session, flowId: live.flowId }).then((flow) => flow.status)).toBe('DISABLED');

    await page.reload();
    await allItemsPage.search(prefix);
    await expect(allItemsPage.row(live.flowName)).toBeVisible();
    await expect(allItemsPage.flowSwitch(live.flowName)).not.toBeChecked();

    await allItemsPage.toggleFlow(live.flowName);
    await expect(allItemsPage.flowSwitch(live.flowName)).toBeChecked();
    await expect.poll(() => readFlow({ request, session, flowId: live.flowId }).then((flow) => flow.status)).toBe('ENABLED');
  });

  test('all flows row actions persist after reload', async ({ page, request, session, seed, cleanup, flowsList }) => {
    const { flowId, flowName } = await seed.flow({ template: webhookEcho, publish: false });
    const renamed = `${flowName} renamed`;
    const copyName = `${renamed} - Copy`;
    const folder = await flowsList.createFolder();
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitFlows();
    await allItemsPage.search(flowName);

    await test.step('Rename the flow', async () => {
      await allItemsPage.renameItem({ from: flowName, to: renamed });
      await expect(allItemsPage.row(renamed)).toBeVisible();
      await expect(allItemsPage.row(flowName)).toBeHidden();

      await page.reload();
      await allItemsPage.search(flowName);
      await expect(allItemsPage.row(renamed)).toBeVisible();
      await expect(allItemsPage.row(flowName)).toBeHidden();
    });

    await test.step('Duplicate the flow', async () => {
      const copyId = await allItemsPage.duplicateFlow({ name: renamed, onCreated: (id) => cleanup.track({ resource: 'flows', id }) });
      await expect(allItemsPage.row(copyName)).toBeVisible();
      const original = await readFlow({ request, session, flowId });
      await expect.poll(() => readFlow({ request, session, flowId: copyId }).then((copy) => JSON.stringify(copy.version.trigger.nextAction?.settings))).toBe(JSON.stringify(original.version.trigger.nextAction?.settings));

      await page.reload();
      await allItemsPage.search(flowName);
      await expect(allItemsPage.row(copyName)).toBeVisible();
      await expect(allItemsPage.row(renamed)).toBeVisible();
    });

    await test.step('Move the flow to a folder', async () => {
      await allItemsPage.moveItemTo({ name: renamed, folderName: folder.displayName });
      await expect.poll(() => readFlow({ request, session, flowId }).then((flow) => flow.folderId)).toBe(folder.id);

      await page.reload();
      await allItemsPage.search(flowName);
      await expect(allItemsPage.row(renamed)).toBeVisible();
      expect((await readFlow({ request, session, flowId })).folderId).toBe(folder.id);
    });

    await test.step('Delete the flow', async () => {
      await allItemsPage.deleteItem(renamed);
      await expect(allItemsPage.row(renamed)).toBeHidden();

      await page.reload();
      await allItemsPage.search(flowName);
      await expect(allItemsPage.row(copyName)).toBeVisible();
      await expect(allItemsPage.row(renamed)).toBeHidden();
      expect(await flowStatusCode({ request, session, flowId })).toBe(404);
    });
  });

  test('all flows bulk delete', async ({ page, request, session, flowsList }) => {
    const prefix = flowsList.newPrefix();
    const [first, second, kept] = await flowsList.seedFlows({ prefix, count: 3, publish: false });
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitFlows();
    await allItemsPage.search(prefix);
    await expect(allItemsPage.row(kept.flowName)).toBeVisible();

    await allItemsPage.selectRows([first.flowName, second.flowName]);
    await expect(allItemsPage.selectionBar()).toContainText('2 selected');
    await allItemsPage.deleteSelected();

    await expect(allItemsPage.row(first.flowName)).toBeHidden();
    await expect(allItemsPage.row(second.flowName)).toBeHidden();
    await expect(allItemsPage.row(kept.flowName)).toBeVisible();
    await expect(allItemsPage.selectionBar()).toBeHidden();

    await page.reload();
    await allItemsPage.search(prefix);
    await expect(allItemsPage.row(kept.flowName)).toBeVisible();
    await expect(allItemsPage.row(first.flowName)).toBeHidden();
    expect(await Promise.all([first, second, kept].map((flow) => flowStatusCode({ request, session, flowId: flow.flowId })))).toEqual([404, 404, 200]);
  });

  test('all flows favorite stays on top after reload', async ({ page, flowsList }) => {
    const prefix = flowsList.newPrefix();
    const rowPrefix = `E2E ${prefix}`;
    const flows = await flowsList.seedFlows({ prefix, count: 3, publish: false });
    const names = flows.map((flow) => flow.flowName).sort((left, right) => left.localeCompare(right));
    const [first, second, favorite] = names;
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitFlows();
    await allItemsPage.search(prefix);

    await allItemsPage.sortBy('Name');
    await allItemsPage.expectRowOrder(names);

    await allItemsPage.addToFavorites(favorite);
    await allItemsPage.expectRowOrder([favorite, first, second]);

    await page.reload();
    await allItemsPage.search(prefix);
    await expect(allItemsPage.starButton({ name: favorite, favorite: true })).toBeVisible();
    await allItemsPage.expectRowOrder([favorite, rowPrefix, rowPrefix]);

    await allItemsPage.removeFromFavorites(favorite);
    await page.reload();
    await allItemsPage.search(prefix);
    await expect(allItemsPage.starButton({ name: favorite, favorite: false })).toBeVisible();
  });

  test('all flows empty state', async ({ page, flowsList, listResponse }) => {
    const [{ flowName }] = await flowsList.seedFlows({ prefix: flowsList.newPrefix(), count: 1, publish: false });
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitFlows();

    await allItemsPage.search(flowName);
    await expect(allItemsPage.row(flowName)).toBeVisible();
    await allItemsPage.search(e2eFlows.uniqueName('no match'));
    await expect(allItemsPage.empty()).toContainText('No workflows match');
    await expect(allItemsPage.row(flowName)).toBeHidden();

    await listResponse.empty({ resource: ALL_FLOWS_RESOURCE });
    await page.reload();
    await expect(allItemsPage.empty()).toContainText('No workflows yet');
    await expect(allItemsPage.count()).toHaveText('0');
    await expect(allItemsPage.table()).toBeHidden();
  });

  test('all flows error state', async ({ page, flowsList, listResponse }) => {
    const [{ flowName }] = await flowsList.seedFlows({ prefix: flowsList.newPrefix(), count: 1, publish: false });
    const restoreFlows = await listResponse.fail({ resource: ALL_FLOWS_RESOURCE });
    const allItemsPage = new AllItemsPage(page);

    await allItemsPage.visitFlows();
    await expect(allItemsPage.errorState()).toBeVisible({ timeout: listResponse.ERROR_STATE_TIMEOUT_MS });
    await expect(allItemsPage.table()).toBeHidden();

    await restoreFlows();
    await allItemsPage.retryAfterError();
    await allItemsPage.search(flowName);
    await expect(allItemsPage.row(flowName)).toBeVisible();
    await expect(allItemsPage.errorState()).toBeHidden();
  });
});

async function readFlow({ request, session, flowId }: { request: APIRequestContext; session: E2eSession; flowId: string }) {
  return e2eApi.callApi<FlowDetails>({ request, session, method: 'GET', path: `/api/v1/flows/${flowId}` });
}

async function flowStatusCode({ request, session, flowId }: { request: APIRequestContext; session: E2eSession; flowId: string }) {
  return e2eApi.callApiStatus({ request, session, method: 'GET', path: `/api/v1/flows/${flowId}` });
}

const PAGE_SIZE = 20;
const DRAFT_COUNT = 19;
const PUBLISHED_COUNT = 2;
const ALL_FLOWS_RESOURCE = 'flows';

type FlowDetails = { status: string; folderId: string | null; version: { trigger: { nextAction?: { settings: unknown } } } };
