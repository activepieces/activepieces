import { mergeTests } from '@playwright/test';
import { e2eApi } from '../../../fixtures/api';
import { test as accessTest } from '../../../fixtures/access';
import { AI_TOOLS_PATH, expect, test as capabilitiesTest } from '../../../fixtures/ai-capabilities';
import { AiCapabilitiesPage } from '../../../pages/ai-capabilities.page';

const test = mergeTests(capabilitiesTest, accessTest);

test.describe('AI capabilities: SearXNG web search', { tag: ['@feature:ai-capabilities', '@surface', '@platform-state'] }, () => {
  test('admin sets SearXNG as the web search provider', async ({ page, webSearchCapability }) => {
    const capabilitiesPage = new AiCapabilitiesPage(page);
    await capabilitiesPage.visit();
    await expect(capabilitiesPage.webSearchStatus()).toContainText('your own SearXNG');

    await capabilitiesPage.openWebSearch();
    await capabilitiesPage.chooseSearxng();
    await capabilitiesPage.fillBaseUrl(webSearchCapability.searxngUrl);
    const saved = await capabilitiesPage.save();
    expect(saved.ok(), await saved.text()).toBe(true);
    await expect(capabilitiesPage.webSearchStatus()).toHaveText('Using SearXNG');
    expect(await webSearchCapability.read()).toMatchObject({ provider: 'searxng', hasApiKey: false, enabled: true, config: { baseUrl: webSearchCapability.searxngUrl } });

    await page.reload();
    await expect(capabilitiesPage.webSearchStatus()).toHaveText('Using SearXNG');
    await capabilitiesPage.openWebSearch();
    await expect(capabilitiesPage.baseUrlInput()).toHaveValue(webSearchCapability.searxngUrl);
    await capabilitiesPage.closeDialog();

    await capabilitiesPage.resetWebSearch();
    await expect(capabilitiesPage.webSearchStatus()).toContainText('your own SearXNG');
    await page.reload();
    await expect(capabilitiesPage.webSearchStatus()).toContainText('your own SearXNG');
    expect(await webSearchCapability.read()).toBeUndefined();
  });

  test('a SearXNG with JSON turned off shows how to fix it', async ({ page, webSearchCapability }) => {
    const capabilitiesPage = new AiCapabilitiesPage(page);
    await capabilitiesPage.visit();
    await capabilitiesPage.openWebSearch();
    await capabilitiesPage.chooseSearxng();
    await capabilitiesPage.fillBaseUrl(`${webSearchCapability.searxngUrl}/json-off`);

    const saved = await capabilitiesPage.save();
    expect(saved.ok()).toBe(false);
    await expect(capabilitiesPage.saveError()).toContainText('Turn on json under search.formats');
    expect(await webSearchCapability.read()).toBeUndefined();
  });

  test('a SearXNG on a private address that is not allowed names AP_SSRF_ALLOW_LIST', async ({ page, webSearchCapability }) => {
    const capabilitiesPage = new AiCapabilitiesPage(page);
    await capabilitiesPage.visit();
    await capabilitiesPage.openWebSearch();
    await capabilitiesPage.chooseSearxng();
    await capabilitiesPage.fillBaseUrl(BLOCKED_PRIVATE_URL);

    const saved = await capabilitiesPage.save();
    expect(saved.ok()).toBe(false);
    await expect(capabilitiesPage.saveError()).toContainText('AP_SSRF_ALLOW_LIST');
    expect(await webSearchCapability.read()).toBeUndefined();
  });

  test('an empty base URL shows an error and saves nothing', async ({ page, webSearchCapability }) => {
    const capabilitiesPage = new AiCapabilitiesPage(page);
    await capabilitiesPage.visit();
    const writes = capabilitiesPage.countAiToolWrites();
    await capabilitiesPage.openWebSearch();
    await capabilitiesPage.chooseSearxng();

    await capabilitiesPage.clickSave();
    await expect(capabilitiesPage.dialog().getByText('Enter a valid URL')).toBeVisible();
    await expect(capabilitiesPage.dialog()).toBeVisible();
    expect(writes()).toBe(0);

    await capabilitiesPage.fillBaseUrl(webSearchCapability.searxngUrl);
    const saved = await capabilitiesPage.save();
    expect(saved.ok(), await saved.text()).toBe(true);
    expect(writes()).toBe(1);
  });

  test('switching the source drops a key typed for the other service', async ({ page, webSearchCapability }) => {
    const capabilitiesPage = new AiCapabilitiesPage(page);
    await capabilitiesPage.visit();
    await capabilitiesPage.openWebSearch();
    await capabilitiesPage.chooseSource('Tavily');
    await capabilitiesPage.apiKeyInput().fill('e2e-tavily-key');

    await capabilitiesPage.chooseSearxng();
    await expect(capabilitiesPage.apiKeyInput()).toHaveValue('');
    await capabilitiesPage.fillBaseUrl(webSearchCapability.searxngUrl);
    const saved = await capabilitiesPage.save();
    expect(saved.ok(), await saved.text()).toBe(true);
    expect(saved.request().postDataJSON()).not.toHaveProperty('auth');
    expect(await webSearchCapability.read()).toMatchObject({ provider: 'searxng', hasApiKey: false });
  });

  test('a user who is not a platform admin cannot save a web search service', async ({ request, viewer, webSearchCapability }) => {
    expect(await e2eApi.callApiStatus({ request, session: viewer.session, method: 'GET', path: `/api/v1/projects/${viewer.session.projectId}` })).toBe(200);

    const status = await e2eApi.callApiStatus({
      request,
      session: viewer.session,
      method: 'POST',
      path: AI_TOOLS_PATH,
      data: { capability: 'WEB_SEARCH', provider: 'searxng', config: { baseUrl: webSearchCapability.searxngUrl } },
    });
    expect(status).toBe(403);
    expect(await webSearchCapability.read()).toBeUndefined();
  });
});

const BLOCKED_PRIVATE_URL = 'http://172.30.0.13:8080';
