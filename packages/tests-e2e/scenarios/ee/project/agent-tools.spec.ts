import { expect, test } from '../../../fixtures/agent-tools';
import { AgentToolsPage } from '../../../pages/agent-tools.page';

test.describe('Agent tools', { tag: '@feature:agents' }, () => {
  test('the piece tool picker asks for the actions meant for agents', async ({ page, session, agent }) => {
    const agentToolsPage = new AgentToolsPage(page);

    const audience = await agentToolsPage.openAndReadPiecePickerAudience({ projectId: session.projectId, agentId: agent.id });

    expect(audience).toBe('ai');
  });
});
