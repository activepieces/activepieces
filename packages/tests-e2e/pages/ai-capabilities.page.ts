import { expect, Locator, Response } from '@playwright/test';
import { BasePage } from './base';

export class AiCapabilitiesPage extends BasePage {
  url = '/platform/ai/capabilities';

  webSearchCard(): Locator {
    return this.page.getByTestId('ai-capability-card-web-search');
  }

  webSearchStatus(): Locator {
    return this.webSearchCard().getByTestId('ai-capability-status');
  }

  dialog(): Locator {
    return this.page.getByRole('dialog', { name: 'Web Search' });
  }

  baseUrlInput(): Locator {
    return this.dialog().getByTestId('ai-capability-base-url');
  }

  saveError(): Locator {
    return this.dialog().getByTestId('ai-capability-error');
  }

  async openWebSearch(): Promise<void> {
    await this.webSearchCard().getByTestId('ai-capability-open').click();
    await expect(this.dialog()).toBeVisible();
  }

  apiKeyInput(): Locator {
    return this.dialog().getByTestId('ai-capability-api-key');
  }

  async chooseSource(name: string): Promise<void> {
    await this.dialog().getByTestId('ai-capability-source').click();
    await this.page.getByRole('option', { name }).click();
  }

  async chooseSearxng(): Promise<void> {
    await this.chooseSource('SearXNG');
    await expect(this.baseUrlInput()).toBeVisible();
  }

  async fillBaseUrl(baseUrl: string): Promise<void> {
    await this.baseUrlInput().fill(baseUrl);
  }

  async save(): Promise<Response> {
    const saved = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/ai-tools');
    await this.clickSave();
    return saved;
  }

  async clickSave(): Promise<void> {
    await this.dialog().getByTestId('ai-capability-submit').click();
  }

  async closeDialog(): Promise<void> {
    await this.page.keyboard.press('Escape');
    await expect(this.dialog()).toBeHidden();
  }

  async resetWebSearch(): Promise<void> {
    await this.webSearchCard().hover();
    await this.webSearchCard().getByTestId('ai-capability-reset').click();
    const deleted = this.page.waitForResponse((response) => response.request().method() === 'DELETE' && new URL(response.url()).pathname.startsWith('/api/v1/ai-tools/'));
    await this.page.getByRole('button', { name: 'Reset', exact: true }).click();
    expect((await deleted).ok()).toBe(true);
  }

  embeddingsCard(): Locator {
    return this.page.getByTestId('ai-capability-card-embeddings');
  }

  embeddingsStatus(): Locator {
    return this.embeddingsCard().getByTestId('ai-capability-status');
  }

  embeddingsDialog(): Locator {
    return this.page.getByRole('dialog', { name: 'Embeddings' });
  }

  embeddingsError(): Locator {
    return this.embeddingsDialog().getByTestId('ai-capability-error');
  }

  async openEmbeddings(): Promise<void> {
    await this.embeddingsCard().getByTestId('ai-capability-open').click();
    await expect(this.embeddingsDialog()).toBeVisible();
  }

  async chooseEmbeddingSource(name: string): Promise<void> {
    await this.embeddingsDialog().getByTestId('ai-capability-source').click();
    await this.page.getByRole('option', { name }).click();
  }

  async chooseEmbeddingModel(modelId: string): Promise<void> {
    await this.embeddingsDialog().getByTestId('ai-capability-model').click();
    await this.page.getByRole('option', { name: modelId }).click();
  }

  async saveEmbeddings(): Promise<Response> {
    const saved = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname.startsWith('/api/v1/ai-tools'));
    await this.embeddingsDialog().getByTestId('ai-capability-submit').click();
    return saved;
  }

  countAiToolWrites(): () => number {
    let count = 0;
    this.page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname.startsWith('/api/v1/ai-tools')) {
        count++;
      }
    });
    return () => count;
  }
}
