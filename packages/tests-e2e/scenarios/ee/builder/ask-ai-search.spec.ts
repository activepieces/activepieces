import { mergeTests } from '@playwright/test';
import { e2eApi } from '../../../fixtures/api';
import { AI_TOOLS_PATH, expect, test as defaultsTest } from '../../../fixtures/ai-defaults';
import { test as stepSettingsTest } from '../../../fixtures/step-settings';
import askAiSearchTemplate from '../../../fixtures/templates/ask-ai-search.json';
import { AskAiStepPage } from '../../../pages/ask-ai-step.page';

const test = mergeTests(defaultsTest, stepSettingsTest);

test.describe('Ask AI search source', { tag: ['@feature:ai-defaults', '@platform-state'] }, () => {
  test('builder picks a search source for an Ask AI step', async ({ page, request, session, seed, savedStepInput, webSearchCapability }) => {
    test.setTimeout(120000);
    const askAiPage = new AskAiStepPage(page);

    await test.step('Admin saves SearXNG for web search', async () => {
      const status = await e2eApi.callApiStatus({ request, session, method: 'POST', path: AI_TOOLS_PATH, data: { capability: 'WEB_SEARCH', provider: 'searxng', config: { baseUrl: webSearchCapability.searxngUrl } } });
      expect(status).toBe(200);
    });

    const flow = await seed.flow({ template: askAiSearchTemplate, publish: false });

    await test.step('The Search With picker lists the platform default and SearXNG', async () => {
      await askAiPage.visitFlow(flow.flowId);
      await askAiPage.openStep('step_1');
      await askAiPage.expectSearchSources(['Platform default (SearXNG)', 'SearXNG', 'Model\'s own search']);
    });

    await test.step('Picking SearXNG saves it on the step', async () => {
      await askAiPage.pickSearchSource('SearXNG');
      await expect
        .poll(async () => (await savedStepInput({ flowId: flow.flowId, stepName: 'step_1' }))?.['searchWith'])
        .toBe('service:searxng');
    });
  });
});
