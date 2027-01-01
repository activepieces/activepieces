import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { e2eApi } from './api';
import { test as base } from './index';
import webhookEcho from './templates/webhook-echo.json';

export const test = base.extend<{ explore: Explore }>({
  explore: async ({ page, request, session, seed }, use) => {
    const exportFlow = async (): Promise<FlowExport> => {
      const { flowId } = await seed.flow({ template: webhookEcho, publish: false });
      return e2eApi.callApi<FlowExport>({ request, session, method: 'GET', path: `/api/v1/flows/${flowId}/template` });
    };
    await use({
      serveOfficialTemplate: async () => {
        const now = new Date().toISOString();
        const template = { ...(await exportFlow()), id: randomUUID(), type: 'OFFICIAL', categories: [CATEGORY], created: now, updated: now };
        const answers = new Map<string, unknown>([
          ['/api/v1/templates', { data: [template], next: null, previous: null }],
          ['/api/v1/templates/categories', { value: [CATEGORY] }],
          [`/api/v1/templates/${template.id}`, template],
          ['/api/v1/templates-telemetry/event', {}],
        ]);
        await page.route((url) => answers.has(url.pathname), (route) => route.fulfill({ json: answers.get(new URL(route.request().url()).pathname) }));
        return template;
      },
      shareFlow: async () => {
        const exported = await exportFlow();
        return e2eApi.callApi<ServedTemplate>({ request, session, method: 'POST', path: '/api/v1/templates', data: { ...exported, description: 'E2E shared flow' } });
      },
      expectImportedFlow: async ({ flowId, template }) => {
        const flow = await e2eApi.callApi<ImportedFlow>({ request, session, method: 'GET', path: `/api/v1/flows/${flowId}` });
        expect(flow).toMatchObject({
          projectId: session.projectId,
          templateId: template.id,
          version: {
            displayName: template.name,
            trigger: {
              settings: { pieceName: '@activepieces/piece-webhook', triggerName: 'catch_webhook' },
              nextAction: { name: 'step_1', settings: { pieceName: '@activepieces/piece-webhook', actionName: 'return_response' } },
            },
          },
        });
      },
    });
  },
});

export { expect } from '@playwright/test';

const CATEGORY = 'E2E category';

type FlowExport = { name: string } & Record<string, unknown>;

type ServedTemplate = { id: string; name: string };

type ImportedFlow = {
  projectId: string;
  templateId: string | null;
  version: { displayName: string; trigger: unknown };
};

type Explore = {
  serveOfficialTemplate: () => Promise<ServedTemplate>;
  shareFlow: () => Promise<ServedTemplate>;
  expectImportedFlow: (params: { flowId: string; template: ServedTemplate }) => Promise<void>;
};
