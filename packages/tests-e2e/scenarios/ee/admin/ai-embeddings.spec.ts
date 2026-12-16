import { mergeTests, Page } from '@playwright/test';
import { test as accessTest } from '../../../fixtures/access';
import { Embeddings, expect, LITELLM_VECTORS, test as embeddingsTest } from '../../../fixtures/ai-embeddings';
import { e2eApi, E2eSession } from '../../../fixtures/api';
import { AgentPage } from '../../../pages/agent.page';
import { AiDefaultsPage } from '../../../pages/ai-defaults.page';
import { AiProvidersPage } from '../../../pages/ai-providers.page';

const test = mergeTests(embeddingsTest, accessTest);

test.describe('AI defaults: LiteLLM embeddings', { tag: ['@feature:ai-defaults', '@platform-state'] }, () => {
  test('admin embeds a knowledge base file through LiteLLM', async ({ page, session, embeddings }) => {
    const { fileId, providerId } = await embedPetsFile({ page, session, embeddings });

    const defaultsPage = new AiDefaultsPage(page);
    await defaultsPage.visit();
    await expect(defaultsPage.embeddingsStatus()).toContainText('e2e-embed');
    expect(await embeddings.read()).toMatchObject({ provider: 'ai_provider', config: { aiProviderId: providerId, modelId: 'e2e-embed' } });
    expect(await embeddings.search({ fileIds: [fileId], vector: LITELLM_VECTORS.big })).toEqual([expect.stringContaining(PET_FEE)]);
  });

  test('switching the embedding model re-indexes the knowledge base', async ({ page, session, embeddings }) => {
    const { fileId } = await embedPetsFile({ page, session, embeddings });
    const altName = e2eApi.uniqueName('litellm alt');
    const providersPage = new AiProvidersPage(page);
    await providersPage.visit();
    const alt = await providersPage.connectLiteLlm({ name: altName, baseUrl: embeddings.proxyUrl('alt'), apiKey: 'sk-e2e', models: '' });
    embeddings.trackProvider(alt.providerId);

    const defaultsPage = new AiDefaultsPage(page);
    await defaultsPage.visit();
    await defaultsPage.openEmbeddings();
    await defaultsPage.chooseEmbeddingSource(altName);
    await defaultsPage.chooseEmbeddingModel('e2e-embed-alt');
    const saved = await defaultsPage.saveEmbeddings();
    expect(saved.ok(), await saved.text()).toBe(true);

    await expect.poll(() => embeddings.search({ fileIds: [fileId], vector: LITELLM_VECTORS.alt }), { timeout: REINDEX_TIMEOUT_MS }).toEqual([expect.stringContaining(PET_FEE)]);
    expect(await embeddings.search({ fileIds: [fileId], vector: LITELLM_VECTORS.big })).toEqual([]);
    const files = await embeddings.listFiles();
    expect(files.find((file) => file.id === fileId)).toMatchObject({ updating: false });
  });

  test('changing the embeddings default warns about re-indexing', async ({ page, embeddings }) => {
    const providersPage = new AiProvidersPage(page);
    await providersPage.visit();
    const key = await providersPage.connectLiteLlm({ name: e2eApi.uniqueName('litellm'), baseUrl: embeddings.proxyUrl('big'), apiKey: 'sk-e2e', models: '' });
    embeddings.trackProvider(key.providerId);

    const defaultsPage = new AiDefaultsPage(page);
    await defaultsPage.visit();
    await defaultsPage.openEmbeddings();

    await expect(defaultsPage.embeddingsDialog().getByText('Files already in knowledge bases are re-indexed')).toBeVisible();
    expect(await embeddings.read()).toBeUndefined();
  });

  test('a LiteLLM embedding model under 768 dimensions is refused', async ({ page, embeddings }) => {
    const providersPage = new AiProvidersPage(page);
    await providersPage.visit();
    const small = await providersPage.connectLiteLlm({ name: e2eApi.uniqueName('litellm'), baseUrl: embeddings.proxyUrl('small'), apiKey: 'sk-e2e', models: '' });
    embeddings.trackProvider(small.providerId);
    await expect(providersPage.syncedModelRow('e2e-embed-small')).toContainText('Embedding');

    const defaultsPage = new AiDefaultsPage(page);
    await defaultsPage.visit();
    await defaultsPage.openEmbeddings();
    await defaultsPage.chooseEmbeddingModel('e2e-embed-small');
    const saved = await defaultsPage.saveEmbeddings();

    expect(saved.ok()).toBe(false);
    await expect(defaultsPage.embeddingsError()).toContainText('384 dimensions');
    expect(await embeddings.read()).toBeUndefined();
  });

  test('admin adds a LiteLLM embedding model by hand', async ({ page, embeddings }) => {
    const providersPage = new AiProvidersPage(page);
    await providersPage.visit();
    const key = await providersPage.connectLiteLlm({ name: e2eApi.uniqueName('litellm'), baseUrl: embeddings.proxyUrl('big'), apiKey: 'sk-e2e', models: '' });
    embeddings.trackProvider(key.providerId);
    await providersPage.openKey(key.providerId);

    await providersPage.addHandModel({ modelId: HAND_MODEL, type: 'Embedding' });
    await providersPage.saveKey(key.providerId);
    await page.reload();

    await expect(providersPage.handAddedModels()).toContainText(HAND_MODEL);
    await expect(providersPage.handAddedModels()).toContainText('Embedding');
    await expect(providersPage.syncedModelRow(HAND_MODEL)).toContainText('Embedding');
    await expect(providersPage.syncedModelRow('e2e-embed')).toContainText('Embedding');
  });

  test('another project cannot search the file', async ({ page, session, embeddings, secondProject }) => {
    const { fileId } = await embedPetsFile({ page, session, embeddings });

    expect(await embeddings.search({ fileIds: [fileId], vector: LITELLM_VECTORS.big, searchSession: secondProject.session })).toEqual([]);
    expect(await embeddings.search({ fileIds: [fileId], vector: LITELLM_VECTORS.big })).toEqual([expect.stringContaining(PET_FEE)]);
  });
});

async function embedPetsFile({ page, session, embeddings }: {
  page: Page;
  session: E2eSession;
  embeddings: Embeddings;
}): Promise<{ fileId: string; providerId: string }> {
  const providersPage = new AiProvidersPage(page);
  await providersPage.visit();
  const { providerId } = await providersPage.connectLiteLlm({ name: e2eApi.uniqueName('litellm'), baseUrl: embeddings.proxyUrl('big'), apiKey: 'sk-e2e', models: '' });
  embeddings.trackProvider(providerId);
  await expect(providersPage.syncedModelRow('e2e-embed')).toContainText('Embedding');

  const defaultsPage = new AiDefaultsPage(page);
  await defaultsPage.visit();
  await defaultsPage.openEmbeddings();
  await defaultsPage.chooseEmbeddingModel('e2e-embed');
  const saved = await defaultsPage.saveEmbeddings();
  expect(saved.ok(), await saved.text()).toBe(true);
  await expect(defaultsPage.embeddingsStatus()).toContainText('e2e-embed');
  await page.reload();
  await expect(defaultsPage.embeddingsStatus()).toContainText('e2e-embed');

  const agent = await embeddings.seedAgent();
  const agentPage = new AgentPage(page);
  await agentPage.openWithoutModel({ projectId: session.projectId, agentId: agent.id });
  const { fileId } = await agentPage.uploadKnowledgeFile({ name: 'pets.txt', content: PETS_FILE });
  embeddings.trackFile(fileId);
  return { fileId, providerId };
}

const PET_FEE = 'The pet fee is 45 dollars per night.';
const PETS_FILE = `Ghosts Hotel pet policy. Guests may bring one cat or one dog per room. ${PET_FEE} Pets are not allowed in the rooftop pool.`;
const HAND_MODEL = 'hand-embed';
const REINDEX_TIMEOUT_MS = 30_000;
