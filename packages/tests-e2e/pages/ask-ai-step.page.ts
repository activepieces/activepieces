import { expect } from '@playwright/test';
import { BuilderPage } from './builder.page';

export class AskAiStepPage extends BuilderPage {
  searchWith() {
    return this.sidebar()
      .getByRole('combobox')
      .filter({ hasText: /Platform default|SearXNG|Model's own search/ });
  }

  async expectSearchSources(names: string[]) {
    await this.searchWith().click();
    for (const name of names) {
      await expect(this.page.getByRole('option', { name, exact: true })).toBeVisible();
    }
  }

  async pickSearchSource(name: string) {
    await this.page.getByRole('option', { name, exact: true }).click();
    await expect(this.searchWith()).toContainText(name);
  }
}
