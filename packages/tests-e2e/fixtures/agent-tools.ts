import { e2eApi } from './api';
import { test as base } from './index';

export const test = base.extend<{ agent: { id: string } }>({
  agent: async ({ request, session, cleanup }, use) => {
    const agent = await e2eApi.callApi<{ id: string }>({
      request,
      session,
      method: 'POST',
      path: '/api/v1/agents',
      data: {
        projectId: session.projectId,
        displayName: e2eApi.uniqueName('agent tools'),
        description: null,
        icon: 'bot',
        color: 'BLUE',
        folderId: null,
        draft: { instructions: 'Use the tools.', provider: null, providerConfigId: null, modelName: null, modelTierId: null },
      },
    });
    cleanup.track({ resource: 'agents', id: agent.id });
    await use(agent);
  },
});

export { expect } from '@playwright/test';
