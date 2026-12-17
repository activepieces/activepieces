import { expect, Locator, Response } from '@playwright/test';
import { BasePage } from './base';

export class UpgradeBannerPage extends BasePage {
  url = '/platform/projects';

  async open(): Promise<void> {
    const loaded = this.page.waitForResponse((response) => isBannerResponse({ response }));
    await this.page.goto(this.url);
    expect((await loaded).status()).toBe(200);
  }

  async reload(): Promise<void> {
    const loaded = this.page.waitForResponse((response) => isBannerResponse({ response }));
    await this.page.reload();
    expect((await loaded).status()).toBe(200);
  }

  banner(): Locator {
    return this.page.getByTestId('upgrade-banner');
  }

  sidebarDot(): Locator {
    return this.page.getByRole('link', { name: 'Upgrades', exact: true }).getByTestId('upgrade-available-dot');
  }

  async review(): Promise<void> {
    await this.banner().getByRole('link', { name: 'Review' }).click();
  }

  async dismiss(): Promise<void> {
    const dismissed = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/v1/upgrades/banner/dismiss'));
    await this.banner().getByRole('button', { name: 'Dismiss' }).click();
    expect((await dismissed).status()).toBe(200);
  }

  upgradesHeading(): Locator {
    return this.page.getByRole('heading', { name: 'Upgrades', level: 1 });
  }
}

function isBannerResponse({ response }: { response: Response }): boolean {
  return response.request().method() === 'GET' && new URL(response.url()).pathname.endsWith('/v1/upgrades/banner');
}
