import { expect, test } from '../../../fixtures/ai-embeddings';
import { e2eApi } from '../../../fixtures/api';
import { AiProvidersPage } from '../../../pages/ai-providers.page';

test.describe('AI providers: models table and key abilities', { tag: ['@feature:ai-providers', '@platform-state'] }, () => {
  test('admin sees embedding models locked on a key', async ({ page, embeddings }) => {
    const providersPage = new AiProvidersPage(page);
    await providersPage.visit();
    const key = await providersPage.connectLiteLlm({ name: e2eApi.uniqueName('litellm'), baseUrl: embeddings.proxyUrl('big'), apiKey: 'sk-e2e', models: '' });
    embeddings.trackProvider(key.providerId);
    await providersPage.openKey(key.providerId);

    const embedder = providersPage.syncedModelRow('e2e-embed').getByRole('checkbox');
    await expect(embedder).toBeDisabled();
    await expect(embedder).toHaveAttribute('data-state', 'checked');
  });

  test("admin filters a key's models by type", async ({ page, embeddings }) => {
    const providersPage = new AiProvidersPage(page);
    await providersPage.visit();
    const key = await providersPage.connectLiteLlm({ name: e2eApi.uniqueName('litellm'), baseUrl: embeddings.proxyUrl('big'), apiKey: 'sk-e2e', models: '' });
    embeddings.trackProvider(key.providerId);
    await providersPage.openKey(key.providerId);

    await providersPage.modelTypeTab('Text').click();
    await expect(providersPage.syncedModelRow('e2e-embed')).toHaveCount(0);
    await providersPage.modelTypeTab('Embedding').click();
    await expect(providersPage.syncedModelRow('e2e-embed')).toContainText('Embedding');
  });

  test('key row shows what the key can do', async ({ page, embeddings }) => {
    const providersPage = new AiProvidersPage(page);
    const name = e2eApi.uniqueName('litellm');
    await providersPage.visit();
    const key = await providersPage.connectLiteLlm({ name, baseUrl: embeddings.proxyUrl('big'), apiKey: 'sk-e2e', models: '' });
    embeddings.trackProvider(key.providerId);
    await providersPage.visit();

    await expect(providersPage.keyAbilities(name).filter({ hasText: 'Embeddings' })).toBeVisible();
  });
});
