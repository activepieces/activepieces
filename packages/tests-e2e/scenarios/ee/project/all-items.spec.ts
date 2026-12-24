import { expect, mergeTests } from '@playwright/test';
import { test as accessTest } from '../../../fixtures/access';
import { test as allItemsTest } from '../../../fixtures/all-items';
import { e2eApi } from '../../../fixtures/api';
import { test as flowsListTest } from '../../../fixtures/flows-list';
import { AllItemsPage } from '../../../pages/all-items.page';
import { BuilderPage } from '../../../pages/builder.page';

const test = mergeTests(accessTest, flowsListTest, allItemsTest);

test.describe('All items › projects', { tag: ['@feature:all-items', '@surface'] }, () => {
  test.describe.configure({ timeout: 90_000 });

  test('all flows lists flows from two projects and opens one', async ({ page, flowsList, secondProject, allItems }) => {
    const prefix = flowsList.newPrefix();
    const [own] = await flowsList.seedFlows({ prefix, count: 1, publish: false });
    const [other] = await flowsList.seedFlows({ prefix, count: 1, publish: false, session: secondProject.session });
    const otherProjectName = await allItems.projectDisplayName({ projectId: secondProject.id });
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitFlows();

    await allItemsPage.search(prefix);
    await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(2);
    await expect(allItemsPage.row(own.flowName)).toBeVisible();
    await expect(allItemsPage.row(own.flowName)).not.toContainText(otherProjectName);
    await expect(allItemsPage.row(other.flowName)).toContainText(otherProjectName);

    await allItemsPage.openRow(other.flowName);
    await expect(page).toHaveURL(new RegExp(`/projects/${secondProject.id}/flows/${other.flowId}`));
    await expect(new BuilderPage(page).step('trigger')).toBeVisible();
  });

  test('all tables lists tables from two projects and opens one', async ({ page, secondProject, allItems }) => {
    const prefix = e2eApi.uniqueName('tables');
    const own = await allItems.seedTable({ name: `${prefix} own` });
    const other = await allItems.seedTable({ name: `${prefix} other`, session: secondProject.session });
    const otherProjectName = await allItems.projectDisplayName({ projectId: secondProject.id });
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitTables();

    await allItemsPage.search(prefix);
    await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(2);
    await expect(allItemsPage.row(own.name)).toBeVisible();
    await expect(allItemsPage.row(own.name)).not.toContainText(otherProjectName);
    await expect(allItemsPage.row(other.name)).toContainText(otherProjectName);

    await allItemsPage.openRow(other.name);
    await allItemsPage.expectTableEditorOpen({ projectId: secondProject.id, tableId: other.id, name: other.name });
  });

  test('all flows hides projects the member cannot read', async ({ browser, baseURL, flowsList, secondProject, viewer, allItems }) => {
    const prefix = flowsList.newPrefix();
    const [hidden] = await flowsList.seedFlows({ prefix, count: 1, publish: false });
    const [readable] = await flowsList.seedFlows({ prefix, count: 1, publish: false, session: secondProject.session });

    const viewerFlows = await allItems.listAcrossProjects({ resource: 'flows', name: prefix, session: viewer.session });
    expect(viewerFlows.map((flow) => ({ id: flow.id, projectId: flow.projectId }))).toEqual([{ id: readable.flowId, projectId: secondProject.id }]);
    const adminFlows = await allItems.listAcrossProjects({ resource: 'flows', name: prefix });
    expect(adminFlows.map((flow) => flow.id).sort()).toEqual([hidden.flowId, readable.flowId].sort());

    const viewerContext = await browser.newContext({
      baseURL,
      storageState: {
        cookies: [],
        origins: [{ origin: new URL(baseURL ?? '').origin, localStorage: [{ name: 'token', value: viewer.session.token }, { name: 'projectId', value: secondProject.id }] }],
      },
    });
    try {
      const allItemsPage = new AllItemsPage(await viewerContext.newPage());
      await allItemsPage.visitFlows();

      await allItemsPage.search(prefix);
      await expect(allItemsPage.row(readable.flowName)).toBeVisible();
      await expect(allItemsPage.row(hidden.flowName)).toBeHidden();
      await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(1);
    } finally {
      await viewerContext.close();
    }
  });

  test('all flows filters by project and groups cards by project', async ({ page, flowsList, secondProject, allItems }) => {
    const prefix = flowsList.newPrefix();
    const [own] = await flowsList.seedFlows({ prefix, count: 1, publish: false });
    const [other] = await flowsList.seedFlows({ prefix, count: 1, publish: false, session: secondProject.session });
    const otherProjectName = await allItems.projectDisplayName({ projectId: secondProject.id });
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitFlows();
    await allItemsPage.search(prefix);
    await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(2);

    await expect(allItemsPage.projectFilter()).toBeVisible();
    await allItemsPage.filterByProject(otherProjectName);
    await expect(allItemsPage.row(other.flowName)).toBeVisible();
    await expect(allItemsPage.row(own.flowName)).toBeHidden();
    await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(1);

    await allItemsPage.filterByProject('All projects');
    await expect(allItemsPage.rowsMatching(prefix)).toHaveCount(2);

    await allItemsPage.switchView('cards');
    await expect(allItemsPage.cardsMatching(prefix)).toHaveCount(2);
    await expect(allItemsPage.card(own.flowName)).toBeVisible();
    await expect(allItemsPage.card(other.flowName)).toBeVisible();
    await expect(allItemsPage.projectSection(otherProjectName)).toBeVisible();
  });

  test('all flows new workflow asks which project', async ({ page, secondProject, allItems, cleanup }) => {
    const otherProjectName = await allItems.projectDisplayName({ projectId: secondProject.id });
    const allItemsPage = new AllItemsPage(page);
    await allItemsPage.visitFlows();

    await allItemsPage.newFlowButton().click();
    await expect(page.getByText('Create it in', { exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: otherProjectName, exact: true })).toBeVisible();

    const flowId = await allItemsPage.createFlowIn({
      projectName: otherProjectName,
      onCreated: (id) => cleanup.track({ resource: 'flows', id }),
    });
    await expect(page).toHaveURL(new RegExp(`/projects/${secondProject.id}/flows/${flowId}`));
  });

  test('all flows hides edit actions on a view-only project', async ({ browser, baseURL, flowsList, secondProject, viewer }) => {
    const prefix = flowsList.newPrefix();
    const [readable] = await flowsList.seedFlows({ prefix, count: 1, publish: true, session: secondProject.session });

    const viewerContext = await browser.newContext({
      baseURL,
      storageState: {
        cookies: [],
        origins: [{ origin: new URL(baseURL ?? '').origin, localStorage: [{ name: 'token', value: viewer.session.token }, { name: 'projectId', value: secondProject.id }] }],
      },
    });
    try {
      const allItemsPage = new AllItemsPage(await viewerContext.newPage());
      await allItemsPage.visitFlows();
      await allItemsPage.search(prefix);
      await expect(allItemsPage.row(readable.flowName)).toBeVisible();

      await expect(allItemsPage.flowSwitch(readable.flowName)).toBeDisabled();
      await allItemsPage.openRowMenuFor(readable.flowName);
      await expect(allItemsPage.menuItems()).toHaveText(['Export']);
    } finally {
      await viewerContext.close();
    }
  });
});
