import { expect, Locator } from '@playwright/test';
import { BasePage } from './base';

export class AiProvidersPage extends BasePage {
  url = `/platform/ai`;

  async connectLiteLlm({ name, baseUrl, apiKey, models }: { name: string; baseUrl: string; apiKey: string; models: string }): Promise<{ providerId: string }> {
    await this.page.getByTestId('ai-provider-add-key').click();
    const dialog = this.page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Provider' }).click();
    await this.page.getByRole('option', { name: 'LiteLLM' }).click();
    await dialog.getByTestId('ai-provider-name').fill(name);
    await dialog.getByTestId('ai-provider-field-baseUrl').fill(baseUrl);
    await dialog.getByTestId('ai-provider-field-apiKey').fill(apiKey);
    await dialog.getByTestId('ai-provider-advanced-toggle').click();
    await expect(dialog.getByTestId('ai-provider-field-apiKeyHeader')).toHaveValue('Authorization');
    await dialog.getByTestId('ai-provider-field-typedModels').fill(models);
    const created = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/ai-providers');
    await dialog.getByTestId('ai-provider-connect-submit').click();
    const response = await created;
    expect(response.ok(), await response.text()).toBe(true);
    const provider: { id: string } = await response.json();
    return { providerId: provider.id };
  }

  async submitApiKey({ provider, name, apiKey }: { provider: string; name: string; apiKey: string }): Promise<{ status: number }> {
    await this.page.getByTestId('ai-provider-add-key').click();
    const dialog = this.page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Provider' }).click();
    await this.page.getByRole('option', { name: provider }).click();
    await dialog.getByTestId('ai-provider-name').fill(name);
    await dialog.getByTestId('ai-provider-field-apiKey').fill(apiKey);
    const created = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/ai-providers');
    await dialog.getByTestId('ai-provider-connect-submit').click();
    const response = await created;
    return { status: response.status() };
  }

  connectError(): Locator {
    return this.page.getByRole('dialog').getByTestId('ai-provider-connect-error');
  }

  async expectModelListed(modelId: string) {
    await expect(this.page.getByTestId('ai-provider-model-list')).toContainText(modelId);
  }

  async openKey(providerId: string): Promise<void> {
    await this.page.goto(`${this.url}?config=${providerId}`);
    await expect(this.page.getByTestId('ai-provider-model-list')).toBeVisible();
  }

  syncedModelRow(modelId: string): Locator {
    return this.page.locator(`[data-testid="ai-provider-model-row"][data-model-id="${modelId}"]`);
  }

  modelTypeTab(name: string): Locator {
    return this.page.getByRole('tab', { name: new RegExp(`^${name}`) });
  }

  keyAbilities(keyName: string): Locator {
    return this.page.getByTestId('ai-provider-config-row').filter({ hasText: keyName }).getByTestId('ai-provider-key-ability');
  }

  handAddedModels(): Locator {
    return this.page.getByTestId('ai-provider-manual-models');
  }

  async addHandModel({ modelId, type }: { modelId: string; type: string }): Promise<void> {
    await this.handAddedModels().getByTestId('ai-provider-manual-model-id').fill(modelId);
    await this.handAddedModels().getByTestId('ai-provider-manual-model-type').click();
    await this.page.getByRole('option', { name: type }).click();
    await this.handAddedModels().getByTestId('ai-provider-manual-model-add').click();
    await expect(this.handAddedModels()).toContainText(modelId);
  }

  async saveKey(providerId: string): Promise<void> {
    const saved = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === `/api/v1/ai-providers/${providerId}`);
    await this.page.getByRole('button', { name: /^Save/ }).click();
    const response = await saved;
    expect(response.ok(), await response.text()).toBe(true);
  }
}
