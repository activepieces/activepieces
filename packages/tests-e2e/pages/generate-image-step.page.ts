import { expect } from '@playwright/test';
import { BuilderPage } from './builder.page';

export class GenerateImageStepPage extends BuilderPage {
  providerPicker() {
    return this.sidebar()
      .getByRole('combobox')
      .filter({ hasText: /Platform default|fal\.ai/ })
      .filter({ hasNotText: /model|Flux|Ideogram|Recraft/ });
  }

  modelPicker() {
    return this.sidebar()
      .getByRole('combobox')
      .filter({ hasText: /Select a fal\.ai model|Flux|Ideogram|Recraft/ });
  }

  async pickProvider(name: string) {
    await this.providerPicker().click();
    await this.page.getByRole('option', { name, exact: true }).click();
    await expect(this.providerPicker()).toContainText(name);
  }

  async pickModel(name: string) {
    await this.modelPicker().click();
    await this.page.getByRole('option', { name, exact: true }).click();
    await expect(this.modelPicker()).toContainText(name);
  }
}
