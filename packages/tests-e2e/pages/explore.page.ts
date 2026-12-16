import { expect, Locator, Response } from '@playwright/test';
import { BasePage } from './base';

export class ExplorePage extends BasePage {
  url = '/templates';

  async search(text: string): Promise<Response> {
    const listed = this.page.waitForResponse((response) => isTemplatesList(response) && new URL(response.url()).searchParams.get('search') === text);
    await this.page.getByTestId('templates-search-input').fill(text);
    return listed;
  }

  async openTemplate(name: string): Promise<void> {
    await this.page.getByRole('heading', { name, exact: true }).click();
  }

  async useTemplate({ onCreated }: { onCreated: (flowId: string) => void }): Promise<string> {
    await this.page.getByRole('button', { name: 'Use Template', exact: true }).click();
    const dialog = this.page.getByRole('dialog', { name: 'Use Template' });
    return this.createFlow({ submit: dialog.getByRole('button', { name: 'Confirm', exact: true }), onCreated });
  }

  async useSharedTemplate({ templateId, onCreated }: { templateId: string; onCreated: (flowId: string) => void }): Promise<string> {
    await this.page.goto(`/templates/${templateId}`);
    return this.createFlow({ submit: this.page.getByRole('button', { name: 'Use Template', exact: true }), onCreated });
  }

  emptyState(): Locator {
    return this.page.getByTestId('templates-empty-state');
  }

  private async createFlow({ submit, onCreated }: { submit: Locator; onCreated: (flowId: string) => void }): Promise<string> {
    const created = this.page.waitForResponse(isFlowCreate);
    await submit.click();
    const response = await created;
    expect(response.ok(), `POST /api/v1/flows failed with ${response.status()}: ${await response.text()}`).toBe(true);
    const { id }: { id: string } = await response.json();
    onCreated(id);
    await this.page.waitForURL(new RegExp(`/flows/${id}`));
    return id;
  }
}

function isTemplatesList(response: Response): boolean {
  return response.request().method() === 'GET' && new URL(response.url()).pathname === '/api/v1/templates';
}

function isFlowCreate(response: Response): boolean {
  return response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/flows';
}
