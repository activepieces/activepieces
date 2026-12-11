import { expect, Response } from '@playwright/test';
import { BasePage } from './base';

export class BillingPage extends BasePage {
  url = '/platform/billing';

  async open(): Promise<BillingInfo> {
    const loaded = this.page.waitForResponse(isBillingInfo);
    await this.visit();
    const response = await loaded;
    expect(response.status(), 'The billing info request failed').toBe(200);
    return response.json();
  }

  async openProject(projectId: string): Promise<void> {
    await this.page.goto(`/projects/${projectId}/automations`);
  }

  async expectPlanAndCredits(info: BillingInfo): Promise<void> {
    await expect(this.page.getByTestId('billing-current-plan')).toHaveText(info.autumnPlanName ?? '');
    await expect(this.page.getByTestId('billing-credits-amount')).toHaveText(info.plan.includedCredits.toLocaleString(LOCALE));
    await expect(this.page.getByTestId('billing-credits-remaining')).toHaveText(`${Math.floor(remainingCredits(info)).toLocaleString(LOCALE)} remaining`);
  }

  async expectRailCredits(info: BillingInfo): Promise<void> {
    await expect(this.page.getByTestId('sidebar-credits-remaining')).toHaveText(railCredits(remainingCredits(info)));
  }
}

function isBillingInfo(response: Response): boolean {
  return response.request().method() === 'GET' && new URL(response.url()).pathname.endsWith('/v1/platform-billing/info');
}

function remainingCredits(info: BillingInfo): number {
  if (info.usage.creditsRemaining === null) {
    throw new Error('The plan of E2E_LICENSE_KEY has unlimited credits, so the billing page and the rail show no remaining balance');
  }
  return info.usage.creditsRemaining;
}

function railCredits(credits: number): string {
  const whole = Math.floor(credits);
  return whole >= COMPACT_CREDITS_FROM
    ? new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 1 }).format(whole)
    : new Intl.NumberFormat(LOCALE).format(whole);
}

const LOCALE = 'en-US';
const COMPACT_CREDITS_FROM = 1_000_000;

export type BillingInfo = {
  autumnPlanName: string | null;
  billingUnavailable: boolean;
  plan: { includedCredits: number };
  usage: { creditsRemaining: number | null };
};
