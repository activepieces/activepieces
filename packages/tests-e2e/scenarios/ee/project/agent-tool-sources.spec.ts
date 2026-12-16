import { e2eApi } from '../../../fixtures/api';
import { expect, test } from '../../../fixtures/agent-tools';
import { AgentToolSourcesPage } from '../../../pages/agent-tool-sources.page';

test.describe('Agent tool sources', { tag: '@feature:ai-defaults' }, () => {
  test('a saved agent switches search from the platform default to the model\'s own search', async ({ page, request, session, agent }) => {
    const toolSourcesPage = new AgentToolSourcesPage(page);

    await test.step('A new agent starts on the platform defaults', async () => {
      await toolSourcesPage.open({ projectId: session.projectId, agentId: agent.id });
      await expect(toolSourcesPage.trigger()).toContainText('Platform defaults');
      await toolSourcesPage.openMenu();
      await expect(toolSourcesPage.source('Search with')).toContainText('Platform default');
    });

    await test.step('Picking the model\'s own search saves it on the agent', async () => {
      await toolSourcesPage.pickSource({ job: 'Search with', option: 'Model\'s own search' });
      await expect(toolSourcesPage.trigger()).toContainText('Custom sources');
      await toolSourcesPage.publish({ agentId: agent.id });
      const saved = await e2eApi.callApi<{ draft: { toolChoices?: unknown } }>({ request, session, method: 'GET', path: `/api/v1/agents/${agent.id}` });
      expect(saved.draft.toolChoices).toEqual({ search: 'model' });
    });

    await test.step('The pick is still there after a reload', async () => {
      await page.reload();
      await expect(toolSourcesPage.trigger()).toContainText('Custom sources');
      await toolSourcesPage.openMenu();
      await expect(toolSourcesPage.source('Search with')).toContainText('Model\'s own search');
    });
  });
});
