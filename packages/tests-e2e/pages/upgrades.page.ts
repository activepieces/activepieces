import { expect, Locator, Response } from '@playwright/test';
import { BasePage } from './base';

export class UpgradesPage extends BasePage {
  url = '/platform/upgrades';

  async open(): Promise<Response> {
    const loaded = this.page.waitForResponse((response) => isReportRequest({ response }));
    await this.page.goto(this.url);
    return loaded;
  }

  sidebarLink(): Locator {
    return this.page.getByRole('link', { name: 'Upgrades', exact: true });
  }

  heading(): Locator {
    return this.page.getByRole('heading', { name: 'Upgrades', level: 1 });
  }

  runningVersion(): Locator {
    return this.page.getByTestId('upgrades-running-version');
  }

  newestRelease(): Locator {
    return this.page.getByTestId('upgrades-newest-release');
  }

  path(): Locator {
    return this.page.getByTestId('upgrades-path');
  }

  versionCard(): Locator {
    return this.page.getByTestId('upgrades-version-card');
  }

  installMethod(): Locator {
    return this.page.getByTestId('upgrades-install-method');
  }

  refreshMessage(): Locator {
    return this.page.getByTestId('upgrades-refresh-message');
  }

  async recheck(): Promise<void> {
    const refreshed = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/v1/upgrades/report/refresh'));
    await this.page.getByTestId('upgrades-recheck').click();
    expect((await refreshed).status()).toBe(200);
  }

  beforeYouUpgrade(): Locator {
    return this.page.getByTestId('upgrades-before');
  }

  beforeSummary(): Locator {
    return this.page.getByTestId('upgrades-before-summary');
  }

  needsReview(): Locator {
    return this.page.getByTestId('upgrades-needs-review');
  }

  notFound(): Locator {
    return this.page.getByTestId('upgrades-not-found');
  }

  async openNotFound(): Promise<void> {
    await this.notFound().getByRole('button', { name: /^Checked, not found on this instance/ }).click();
  }

  migrationsRow(): Locator {
    return this.page.getByTestId('upgrades-migrations-row');
  }

  pieceMigrationsRow(): Locator {
    return this.page.getByTestId('upgrades-piece-migrations-row');
  }

  pieceMove(piece: string): Locator {
    return this.pieceMigrationsRow().getByTestId('upgrades-piece-move').filter({ hasText: piece });
  }

  async expandRow(row: Locator, title: string): Promise<void> {
    await row.getByRole('button', { name: title }).click();
    await expect(row.getByRole('button', { name: title })).toHaveAttribute('aria-expanded', 'true');
  }

  feedBanner(): Locator {
    return this.page.getByTestId('upgrades-feed-banner');
  }

  noBreakingChanges(): Locator {
    return this.page.getByTestId('upgrades-no-breaking-changes');
  }

  reviewRows(): Locator {
    return this.page.getByTestId('upgrades-report-row');
  }

  reviewRow(title: string): Locator {
    return this.reviewRows().filter({ hasText: title });
  }

  releaseSections(): Locator {
    return this.page.getByTestId('upgrades-release-section');
  }

  releaseSection(tag: string): Locator {
    return this.releaseSections().filter({ has: this.page.getByRole('heading', { name: new RegExp(`^${tag.replace(/\./g, '\\.')}`) }) });
  }

  async pickTarget(tag: string): Promise<void> {
    const loaded = this.page.waitForResponse((response) => isReportRequest({ response }) && new URL(response.url()).searchParams.get('target') === tag);
    await this.page.getByTestId('upgrades-target-picker').click();
    await this.page.getByRole('option', { name: new RegExp(`^${tag.replace(/\./g, '\\.')}`) }).click();
    await loaded;
  }

  async openReleaseNotes(): Promise<void> {
    await this.page.getByTestId('upgrades-release-notes-open').click();
    await expect(this.page.getByTestId('upgrades-release-notes')).toBeVisible();
  }

  async copyForSupport(): Promise<string> {
    await this.page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const health = this.page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/v1/health/system'));
    const diagnostics = this.page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/v1/health/diagnostics'));
    await this.page.getByTestId('upgrades-copy-for-support').click();
    expect((await health).status()).toBe(200);
    expect((await diagnostics).status()).toBe(200);
    await expect(this.page.getByText('Copied to clipboard')).toBeVisible();
    return this.page.evaluate(() => navigator.clipboard.readText());
  }
}

function isReportRequest({ response }: { response: Response }): boolean {
  return response.request().method() === 'GET' && new URL(response.url()).pathname.endsWith('/v1/upgrades/report');
}
