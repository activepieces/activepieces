import { faker } from '@faker-js/faker';
import { expect, test } from '../../../fixtures';
import { e2eApi } from '../../../fixtures/api';
import { AiProvidersPage } from '../../../pages/ai-providers.page';

test.describe('Vercel AI Gateway provider', { tag: ['@feature:ai-providers'] }, () => {
  test('connect vercel ai gateway with a wrong key is refused', async ({ page }) => {
    const providersPage = new AiProvidersPage(page);
    const name = e2eApi.uniqueName('vercel');

    await providersPage.visit();
    const { status } = await providersPage.submitApiKey({
      provider: 'Vercel AI Gateway',
      name,
      apiKey: `vck_${faker.string.alphanumeric({ length: 24 })}`,
    });

    expect(status).toBeGreaterThanOrEqual(400);
    await expect(providersPage.connectError()).toBeVisible();
    await page.reload();
    await expect(page.getByText(name)).toHaveCount(0);
  });
});
