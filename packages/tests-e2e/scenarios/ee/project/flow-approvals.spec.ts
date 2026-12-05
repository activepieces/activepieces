import { mergeTests } from '@playwright/test';
import { e2eApi } from '../../../fixtures/api';
import { expect, test as flowApprovalsTest } from '../../../fixtures/flow-approvals';
import { test as flowsListTest } from '../../../fixtures/flows-list';
import { test as listResponseTest } from '../../../fixtures/list-response';
import webhookEcho from '../../../fixtures/templates/webhook-echo.json';
import { BuilderPage } from '../../../pages/builder.page';
import { FlowApprovalsPage } from '../../../pages/flow-approvals.page';

const test = mergeTests(flowApprovalsTest, flowsListTest, listResponseTest);

test.describe('Flow Approvals', { tag: '@feature:flow-approvals' }, () => {
  test.describe.configure({ timeout: 120_000 });

  test('an admin approves an editor\'s request from the pending approvals page and the flow goes live', async ({ page, seed, sensitiveProject, editor, flowApprovals }) => {
    const { flowId, flowName, webhookUrl } = await seed.flow({ template: webhookEcho, publish: false, session: sensitiveProject.session });
    await flowApprovals.requestPublish({ flowId, editorSession: editor.session });
    const approval = await flowApprovals.pendingRequestOf({ projectId: sensitiveProject.id, flowId });
    await flowApprovals.changeDraft({ flowId, editorSession: editor.session });
    expect((await flowApprovals.readFlow({ flowId })).publishedVersionId, 'A pending request must not publish the flow').toBeNull();
    const approvalsPage = new FlowApprovalsPage(page);

    await approvalsPage.visitProject(sensitiveProject.id);
    await approvalsPage.pendingApprovalsTab().click();
    await expect(approvalsPage.row(flowName)).toBeVisible();
    await approvalsPage.review(flowName);
    await expect(approvalsPage.banner()).toBeVisible();
    await approvalsPage.approve();

    const flow = await flowApprovals.readFlow({ flowId });
    expect(flow.publishedVersionId).toBe(approval.flowVersionId);
    expect(flow.status).toBe('ENABLED');
    const value = e2eApi.uniqueName('approved');
    await new BuilderPage(page).expectSyncWebhookResponse({ url: `${webhookUrl}/sync?value=${encodeURIComponent(value)}`, expected: { value } });
    await approvalsPage.visitApprovals(sensitiveProject.id);
    await expect(approvalsPage.emptyState()).toBeVisible();
    await expect(approvalsPage.row(flowName)).toHaveCount(0);
    await flowApprovals.expectAuditEvents({ projectId: sensitiveProject.id, approvalRequestId: approval.id, actions: ['flow.approval.requested', 'flow.approval.granted'] });
  });

  test('a rejected request keeps the published version running', async ({ page, seed, sensitiveProject, editor, flowApprovals }) => {
    const { flowId, webhookUrl } = await seed.flow({ template: webhookEcho, publish: true, session: sensitiveProject.session });
    const live = await flowApprovals.readFlow({ flowId });
    await flowApprovals.changeDraft({ flowId, editorSession: editor.session });
    await flowApprovals.requestPublish({ flowId, editorSession: editor.session });
    const approval = await flowApprovals.pendingRequestOf({ projectId: sensitiveProject.id, flowId });
    const reason = e2eApi.uniqueName('reason');
    const approvalsPage = new FlowApprovalsPage(page);

    await page.goto(`/projects/${sensitiveProject.id}/flows/${flowId}?versionId=${approval.flowVersionId}`);
    await expect(approvalsPage.banner()).toBeVisible();
    await approvalsPage.reject(reason);
    await expect(approvalsPage.banner()).toBeHidden();

    const rejected = await flowApprovals.list({ projectId: sensitiveProject.id, state: 'REJECTED' });
    expect(rejected.filter((request) => request.id === approval.id).map(({ state, rejectionReason }) => ({ state, rejectionReason }))).toEqual([{ state: 'REJECTED', rejectionReason: reason }]);
    const flow = await flowApprovals.readFlow({ flowId });
    expect(flow.publishedVersionId, 'The rejection replaced the published version').toBe(live.publishedVersionId);
    expect(flow.status).toBe('ENABLED');
    const value = e2eApi.uniqueName('still-live');
    await new BuilderPage(page).expectSyncWebhookResponse({ url: `${webhookUrl}/sync?value=${encodeURIComponent(value)}`, expected: { value } });
  });

  test('an editor requests approval from the builder and withdraws it', async ({ browser, baseURL, seed, sensitiveProject, editor, flowApprovals }) => {
    const { flowId } = await seed.flow({ template: webhookEcho, publish: false, session: sensitiveProject.session });
    const editorContext = await browser.newContext({
      baseURL,
      storageState: {
        cookies: [],
        origins: [{ origin: new URL(baseURL ?? '').origin, localStorage: [{ name: 'token', value: editor.session.token }, { name: 'projectId', value: sensitiveProject.id }] }],
      },
    });
    try {
      const editorPage = new FlowApprovalsPage(await editorContext.newPage());

      await editorPage.visitFlow({ projectId: sensitiveProject.id, flowId });
      await editorPage.requestApproval();
      await expect(editorPage.banner()).toBeVisible();
      await editorPage.page.reload();
      await expect(editorPage.banner(), 'The request did not stay after a reload').toBeVisible();
      const approval = await flowApprovals.pendingRequestOf({ projectId: sensitiveProject.id, flowId });
      await editorPage.withdraw();
      await expect(editorPage.banner()).toBeHidden();
      await expect(editorPage.requestApprovalButton()).toBeVisible();

      expect((await flowApprovals.list({ projectId: sensitiveProject.id })).filter((request) => request.id === approval.id), 'A withdrawn request must be deleted').toEqual([]);
      const flow = await flowApprovals.readFlow({ flowId });
      expect({ publishedVersionId: flow.publishedVersionId, versionState: flow.version.state }).toEqual({ publishedVersionId: null, versionState: 'DRAFT' });
    } finally {
      await editorContext.close();
    }
  });

  test('an editor cannot approve or reject a request: the server refuses', async ({ request, seed, sensitiveProject, editor, flowApprovals }) => {
    const { flowId } = await seed.flow({ template: webhookEcho, publish: false, session: sensitiveProject.session });
    await flowApprovals.requestPublish({ flowId, editorSession: editor.session });
    const approval = await flowApprovals.pendingRequestOf({ projectId: sensitiveProject.id, flowId });
    const path = `/api/v1/flow-approval-requests/${approval.id}`;

    expect(await e2eApi.callApiStatus({ request, session: editor.session, method: 'GET', path: `/api/v1/flow-approval-requests?projectId=${sensitiveProject.id}` }), 'The editor cannot list the requests of its own project').toBe(200);
    expect(await e2eApi.callApiStatus({ request, session: editor.session, method: 'POST', path: `${path}/approve` })).toBe(403);
    expect(await e2eApi.callApiStatus({ request, session: editor.session, method: 'POST', path: `${path}/reject`, data: {} })).toBe(403);

    expect((await flowApprovals.pendingRequestOf({ projectId: sensitiveProject.id, flowId })).id).toBe(approval.id);
    expect((await flowApprovals.readFlow({ flowId })).publishedVersionId).toBeNull();
  });

  test('a request of one project does not show in another project', async ({ request, session, seed, sensitiveProject, editor, flowApprovals }) => {
    const { flowId } = await seed.flow({ template: webhookEcho, publish: false, session: sensitiveProject.session });
    await flowApprovals.requestPublish({ flowId, editorSession: editor.session });
    const approval = await flowApprovals.pendingRequestOf({ projectId: sensitiveProject.id, flowId });

    expect(await e2eApi.callApiStatus({ request, session: editor.session, method: 'GET', path: `/api/v1/flow-approval-requests?projectId=${session.projectId}` }), 'The editor is not a member of the default project').toBe(403);
    expect((await flowApprovals.list({ projectId: session.projectId })).map((request) => request.id)).not.toContain(approval.id);
    expect((await flowApprovals.list({ projectId: sensitiveProject.id })).map((request) => request.id)).toContain(approval.id);
  });

  test('the sensitive project switch stays as set after a reload', async ({ page, request, secondProject }) => {
    const approvalsPage = new FlowApprovalsPage(page);
    const readSensitive = async () => (await e2eApi.callApi<{ sensitive: boolean }>({ request, session: secondProject.session, method: 'GET', path: `/api/v1/projects/${secondProject.id}` })).sensitive;

    await approvalsPage.visitProject(secondProject.id);
    await approvalsPage.openSettings();
    await expect(approvalsPage.sensitiveSwitch()).not.toBeChecked();
    await approvalsPage.toggleSensitive(secondProject.id);
    await page.reload();
    await expect(approvalsPage.pendingApprovalsTab()).toBeVisible();
    await approvalsPage.openSettings();
    await expect(approvalsPage.sensitiveSwitch()).toBeChecked();
    expect(await readSensitive()).toBe(true);

    await approvalsPage.toggleSensitive(secondProject.id);
    await expect(approvalsPage.pendingApprovalsTab(), 'The tab stayed after the project stopped being sensitive').toHaveCount(0);
    await page.reload();
    await approvalsPage.openSettings();
    await expect(approvalsPage.sensitiveSwitch()).not.toBeChecked();
    expect(await readSensitive()).toBe(false);
  });

  test('the pending approvals table pages through 11 requests and keeps the page after a reload', async ({ page, sensitiveProject, editor, flowsList, flowApprovals }) => {
    const prefix = flowsList.newPrefix();
    const flows = await flowsList.seedFlows({ prefix, count: 11, publish: false, session: sensitiveProject.session });
    await Promise.all(flows.map(({ flowId }) => flowApprovals.requestPublish({ flowId, editorSession: editor.session })));
    const names = flows.map((flow) => flow.flowName);
    const approvalsPage = new FlowApprovalsPage(page);

    await approvalsPage.visitApprovals(sensitiveProject.id);
    await expect(approvalsPage.pendingApprovalsTab()).toContainText('10+');
    await expect(approvalsPage.rows(prefix)).toHaveCount(10);
    const firstPage = await approvalsPage.shownNames({ prefix, names });
    await approvalsPage.nextPage();
    await expect(approvalsPage.rows(prefix)).toHaveCount(1);
    await page.reload();
    await expect(approvalsPage.rows(prefix), 'The reload lost the page').toHaveCount(1);
    const secondPage = await approvalsPage.shownNames({ prefix, names });
    await approvalsPage.previousPage();
    await expect(approvalsPage.rows(prefix)).toHaveCount(10);

    expect([...firstPage, ...secondPage].sort()).toEqual([...names].sort());
  });

  test('a failed pending approvals request shows the error state', async ({ page, sensitiveProject, listResponse }) => {
    const restore = await listResponse.fail({ resource: 'flow-approval-requests' });
    const approvalsPage = new FlowApprovalsPage(page);

    await approvalsPage.visitApprovals(sensitiveProject.id);
    await expect(approvalsPage.errorState()).toBeVisible({ timeout: listResponse.ERROR_STATE_TIMEOUT_MS });
    await restore();
    await approvalsPage.retryAfterError();
    await expect(approvalsPage.emptyState()).toBeVisible();
  });
});
