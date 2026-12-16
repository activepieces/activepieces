import { mergeTests } from '@playwright/test';
import { e2eApi } from '../../../fixtures/api';
import { test as accessTest } from '../../../fixtures/access';
import { AI_TOOLS_PATH, expect, test as defaultsTest } from '../../../fixtures/ai-defaults';
import { AiDefaultsPage } from '../../../pages/ai-defaults.page';

const test = mergeTests(defaultsTest, accessTest);

test.describe('AI defaults: SearXNG web search', { tag: ['@feature:ai-defaults', '@surface', '@platform-state'] }, () => {
  test('admin sees the default jobs', async ({ page, webSearchCapability }) => {
    const defaultsPage = new AiDefaultsPage(page);
    await defaultsPage.visit();

    for (const slug of ['web-search', 'image-generation', 'web-scraping', 'embeddings']) {
      await expect(defaultsPage.row(slug)).toBeVisible();
    }
    await expect(defaultsPage.webSearchStatus()).toHaveText(/^Auto/);
    expect(await webSearchCapability.read()).toBeUndefined();
  });

  test('admin sets SearXNG as the web search provider', async ({ page, webSearchCapability }) => {
    const defaultsPage = new AiDefaultsPage(page);
    await defaultsPage.visit();
    await expect(defaultsPage.webSearchStatus()).toHaveText(/^Auto/);

    await defaultsPage.openWebSearch();
    await defaultsPage.chooseSearxng();
    await defaultsPage.fillBaseUrl(webSearchCapability.searxngUrl);
    const saved = await defaultsPage.save();
    expect(saved.ok(), await saved.text()).toBe(true);
    await expect(defaultsPage.webSearchStatus()).toHaveText('SearXNG');
    expect(await webSearchCapability.read()).toMatchObject({ provider: 'searxng', hasApiKey: false, enabled: true, config: { baseUrl: webSearchCapability.searxngUrl } });

    await page.reload();
    await expect(defaultsPage.webSearchStatus()).toHaveText('SearXNG');
    await defaultsPage.openWebSearch();
    await expect(defaultsPage.baseUrlInput()).toHaveValue(webSearchCapability.searxngUrl);
    await defaultsPage.closeDialog();
  });

  test('admin switches web search to auto and back without re-entering the key', async ({ page, webSearchCapability }) => {
    const defaultsPage = new AiDefaultsPage(page);
    await defaultsPage.visit();
    await defaultsPage.openWebSearch();
    await defaultsPage.chooseSearxng();
    await defaultsPage.fillBaseUrl(webSearchCapability.searxngUrl);
    expect((await defaultsPage.save()).ok()).toBe(true);

    await defaultsPage.switchWebSearchToAuto();
    await page.reload();
    await expect(defaultsPage.webSearchStatus()).toHaveText(/^Auto/);
    expect(await webSearchCapability.read()).toMatchObject({ provider: 'searxng', enabled: false });

    await defaultsPage.openWebSearch();
    await expect(defaultsPage.dialog().getByTestId('ai-capability-source')).toHaveText(/^Auto/);
    await defaultsPage.chooseSearxng();
    await expect(defaultsPage.baseUrlInput()).toHaveValue(webSearchCapability.searxngUrl);
    expect((await defaultsPage.save()).ok()).toBe(true);
    await expect(defaultsPage.webSearchStatus()).toHaveText('SearXNG');
    expect(await webSearchCapability.read()).toMatchObject({ provider: 'searxng', enabled: true });
  });

  test('a SearXNG with JSON turned off shows how to fix it', async ({ page, webSearchCapability }) => {
    const defaultsPage = new AiDefaultsPage(page);
    await defaultsPage.visit();
    await defaultsPage.openWebSearch();
    await defaultsPage.chooseSearxng();
    await defaultsPage.fillBaseUrl(`${webSearchCapability.searxngUrl}/json-off`);

    const saved = await defaultsPage.save();
    expect(saved.ok()).toBe(false);
    await expect(defaultsPage.saveError()).toContainText('Turn on json under search.formats');
    expect(await webSearchCapability.read()).toBeUndefined();
  });

  test('a SearXNG on a private address that is not allowed names AP_SSRF_ALLOW_LIST', async ({ page, webSearchCapability }) => {
    const defaultsPage = new AiDefaultsPage(page);
    await defaultsPage.visit();
    await defaultsPage.openWebSearch();
    await defaultsPage.chooseSearxng();
    await defaultsPage.fillBaseUrl(BLOCKED_PRIVATE_URL);

    const saved = await defaultsPage.save();
    expect(saved.ok()).toBe(false);
    await expect(defaultsPage.saveError()).toContainText('AP_SSRF_ALLOW_LIST');
    expect(await webSearchCapability.read()).toBeUndefined();
  });

  test('an empty base URL shows an error and saves nothing', async ({ page, webSearchCapability }) => {
    const defaultsPage = new AiDefaultsPage(page);
    await defaultsPage.visit();
    const writes = defaultsPage.countAiToolWrites();
    await defaultsPage.openWebSearch();
    await defaultsPage.chooseSearxng();

    await defaultsPage.clickSave();
    await expect(defaultsPage.dialog().getByText('Enter a valid URL')).toBeVisible();
    await expect(defaultsPage.dialog()).toBeVisible();
    expect(writes()).toBe(0);

    await defaultsPage.fillBaseUrl(webSearchCapability.searxngUrl);
    const saved = await defaultsPage.save();
    expect(saved.ok(), await saved.text()).toBe(true);
    expect(writes()).toBe(1);
  });

  test('switching the source drops a key typed for the other service', async ({ page, webSearchCapability }) => {
    const defaultsPage = new AiDefaultsPage(page);
    await defaultsPage.visit();
    await defaultsPage.openWebSearch();
    await defaultsPage.chooseSource('Tavily');
    await defaultsPage.apiKeyInput().fill('e2e-tavily-key');

    await defaultsPage.chooseSearxng();
    await expect(defaultsPage.apiKeyInput()).toHaveValue('');
    await defaultsPage.fillBaseUrl(webSearchCapability.searxngUrl);
    const saved = await defaultsPage.save();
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
