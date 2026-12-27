import { expect, type Request } from '@playwright/test';
import { test } from '../../../fixtures';
import { e2eFlows } from '../../../fixtures/flows';
import { AutomationsPage } from '../../../pages/automations.page';
import { BrowserSetupPage } from '../../../pages/browser-setup.page';
import { BuilderPage } from '../../../pages/builder.page';

test.describe('Browser automation', () => {
  test('the Run Agent step offers a browser', async ({ page, cleanup }) => {
    const automationsPage = new AutomationsPage(page);
    const builderPage = new BuilderPage(page);

    await test.step('Add a Run Agent step to a new flow', async () => {
      cleanup.track({ resource: 'flows', id: await automationsPage.createFlow() });
      await builderPage.nameNewFlow(e2eFlows.uniqueName('browser agent'));
      await builderPage.selectTrigger({ piece: 'Webhook', trigger: 'Catch Webhook' });
      await builderPage.addStep({ after: 'trigger', piece: 'AI', action: 'Run Agent' });
    });

    await builderPage.expectSwitchProperty('Use a browser');
  });

  test('a browser key that is too long is refused before it reaches the provider', async ({ page }) => {
    const browserSetupPage = new BrowserSetupPage(page);
    const requests: Request[] = [];
    page.on('request', (request) => requests.push(request));

    await browserSetupPage.openPlatformConnect();
    await browserSetupPage.typeApiKey('k'.repeat(600));

    await browserSetupPage.expectApiKeyError('This API key is too long');
    expect(requests.filter(savesPlatformKey)).toEqual([]);
  });
});

function savesPlatformKey(request: Request): boolean {
  return request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/agents/platform-browser-connection';
}
