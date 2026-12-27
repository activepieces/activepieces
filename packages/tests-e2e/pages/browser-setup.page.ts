import { expect } from '@playwright/test';
import { BasePage } from './base';

export class BrowserSetupPage extends BasePage {
  url = '/platform/ai/capabilities';

  async openPlatformConnect() {
    await this.visit();
    await this.page.getByTestId('browser-automation-setup').click();
    const apiKey = this.page.getByTestId('browser-connect-api-key');
    const replaceKey = this.page.getByTestId('browser-replace-key');
    await expect(apiKey.or(replaceKey)).toBeVisible();
    if (await replaceKey.isVisible()) {
      await replaceKey.click();
    }
    await expect(apiKey).toBeVisible();
  }

  async typeApiKey(apiKey: string) {
    await this.page.getByTestId('browser-connect-api-key').fill(apiKey);
  }

  async expectApiKeyError(message: string) {
    await expect(this.page.getByRole('dialog', { name: 'Browser' }).getByText(message, { exact: true })).toBeVisible();
  }
}
