import { expect, Locator } from '@playwright/test';
import { BasePage } from './base';

export class PlatformConnectionsPage extends BasePage {
  url = '/platform/connections';

  async createGlobalConnection({ pieceName, name, fields, project }: {
    pieceName: string;
    name: string;
    fields: Record<string, string>;
    project: string;
  }): Promise<string> {
    await this.addGlobalConnectionButton().click();
    const dialog = this.page.getByRole('dialog', { name: 'Add a global connection' });
    await dialog.getByRole('combobox', { name: 'Piece' }).click();
    await this.page.getByPlaceholder('Search pieces').fill(pieceName);
    await this.page.getByRole('button', { name: new RegExp(`^${pieceName}`) }).click();
    await dialog.getByLabel('Name', { exact: true }).fill(name);
    for (const [label, value] of Object.entries(fields)) {
      await dialog.getByLabel(label).fill(value);
    }
    await dialog.getByTestId('project-selector').getByRole('combobox').click();
    await this.page.getByRole('option', { name: project, exact: true }).click();
    await this.page.keyboard.press('Escape');
    const created = this.page.waitForResponse(
      (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/global-connections',
    );
    await dialog.getByRole('button', { name: /^Connect to / }).click();
    const response = await created;
    expect(response.ok(), `Creating the global connection failed with ${response.status()}`).toBe(true);
    await expect(dialog).toBeHidden();
    const connection: { id: string } = await response.json();
    return connection.id;
  }

  async pickConnectionInStep(name: string): Promise<void> {
    await this.page.getByTestId('right-sidebar').getByRole('combobox', { name: 'Connection' }).click();
    await this.page.getByRole('option', { name }).click();
  }

  async filterByName(name: string): Promise<void> {
    await this.page.getByPlaceholder('Search by name or piece', { exact: true }).fill(name);
    await this.page.waitForURL((url) => url.searchParams.get('displayName') === name);
  }

  addGlobalConnectionButton(): Locator {
    return this.page.getByRole('button', { name: 'Add global connection', exact: true });
  }

  async expectGlobalConnectionsHidden(): Promise<void> {
    await expect(this.page.getByText('Every connection builders made in your projects.', { exact: true })).toBeVisible();
    await expect(this.addGlobalConnectionButton()).toHaveCount(0);
  }

  row(name: string): Locator {
    return this.page.getByRole('row').filter({ has: this.page.getByText(name, { exact: true }) });
  }

  rowsMatching(text: string): Locator {
    return this.page.getByRole('row').filter({ hasText: text });
  }
}
