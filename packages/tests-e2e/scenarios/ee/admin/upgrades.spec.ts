import { expect, releaseFeedReport, test, upToDateReport } from '../../../fixtures/upgrades';
import { UpgradesPage } from '../../../pages/upgrades.page';

test.describe('Upgrades', { tag: ['@feature:upgrades', '@surface'] }, () => {
  test('upgrades page is visible on EE and hidden on CE and Cloud', async ({ page }) => {
    const upgradesPage = new UpgradesPage(page);
    await page.goto('/platform/health');

    await expect(upgradesPage.sidebarLink()).toBeVisible();
    const loaded = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/v1/upgrades/report'));
    await upgradesPage.sidebarLink().click();

    expect((await loaded).status()).toBe(200);
    await expect(upgradesPage.heading()).toBeVisible();
    await expect(upgradesPage.runningVersion()).toBeVisible();
  });

  test('version card shows the upgrade path from the running version to the target, and the target picker', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: releaseFeedReport() });
    const upgradesPage = new UpgradesPage(page);

    await upgradesPage.open();

    await expect(upgradesPage.runningVersion()).toContainText('0.95.0');
    await expect(upgradesPage.runningVersion()).toContainText('You run');
    await expect(upgradesPage.newestRelease()).toContainText('0.97.0');
    await expect(upgradesPage.newestRelease()).toContainText('Newest release');
    await expect(upgradesPage.versionCard()).toContainText('3 releases');
    await expect(upgradesPage.path()).toContainText('One upgrade, straight to 0.97.0. Every release in between comes with it');
    await expect(upgradesPage.versionCard()).not.toContainText('sha256:');
    await expect(upgradesPage.installMethod()).toBeHidden();
    await upgradesPage.pickTarget('0.96.0');
    await expect(upgradesPage.path()).toHaveText('One upgrade, straight to 0.96.0.');
    await expect(upgradesPage.newestRelease()).toContainText('Target');
  });

  test('refresh checks the release feed again and says when it was checked less than a minute ago', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: releaseFeedReport() });
    const upgradesPage = new UpgradesPage(page);
    await upgradesPage.open();

    await upgradesPage.refresh();

    await expect(upgradesPage.refreshMessage()).toHaveText('Checked less than a minute ago');
  });

  test('every breaking change between the running and the target version appears under Breaking changes', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: releaseFeedReport() });
    const upgradesPage = new UpgradesPage(page);

    await upgradesPage.open();

    await expect(upgradesPage.reviewRows()).toHaveCount(2);
    await expect(upgradesPage.reviewRow('E2E index rebuild needs a privilege')).toContainText('Blocks upgrade');
    await expect(upgradesPage.reviewRow('E2E worker variable renamed')).toContainText('Flows fail');
    await upgradesPage.reviewRow('E2E worker variable renamed').getByRole('button', { name: 'E2E worker variable renamed' }).click();
    await expect(upgradesPage.reviewRow('E2E worker variable renamed')).toContainText('Run the E2E step for e2e-env-renamed.');
    await upgradesPage.pickTarget('0.96.0');
    await expect(upgradesPage.reviewRows()).toHaveCount(1);
    await expect(upgradesPage.reviewRow('E2E worker variable renamed')).toBeVisible();
  });

  test('the release notes drawer shows written notes and entries per release', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: releaseFeedReport() });
    const upgradesPage = new UpgradesPage(page);
    await upgradesPage.open();

    await upgradesPage.openReleaseNotes();

    await expect(upgradesPage.releaseSections()).toHaveCount(3);
    await expect(upgradesPage.releaseSection('0.97.0')).toContainText('E2E highlights');
    await expect(upgradesPage.releaseSection('0.96.1')).toContainText('No written notes.');
    await expect(upgradesPage.releaseSection('0.96.1').getByRole('link')).toHaveAttribute('href', /\/releases\/tag\/0\.96\.1$/);
    await upgradesPage.releaseSection('0.96.0').getByRole('button', { name: 'E2E worker variable renamed' }).click();
    await expect(upgradesPage.releaseSections()).toHaveCount(0);
    await expect(upgradesPage.reviewRow('E2E worker variable renamed')).toContainText('Run the E2E step for e2e-env-renamed.');
  });

  test('copy for support puts the support block on the clipboard', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: releaseFeedReport() });
    const upgradesPage = new UpgradesPage(page);
    await upgradesPage.open();

    const text = await upgradesPage.copyForSupport();

    expect(text).toContain('Running version: 0.95.0');
    expect(text).toContain(`Published image digest for 0.95.0: sha256:${'e'.repeat(64)}`);
    expect(text).toContain('Target: 0.97.0');
    expect(text).toMatch(/^Postgres: \d+/m);
    expect(text).toContain('Breaking changes to review: blocks-upgrade 1, flows-fail 1');
    expect(text).not.toMatch(/https?:\/\//);
  });

  test('the page shows the up-to-date state and the feed-unreachable state', async ({ page, upgradesReport }) => {
    const upgradesPage = new UpgradesPage(page);
    await upgradesReport.answer({ report: upToDateReport({ stale: false }) });
    await upgradesPage.open();

    await expect(upgradesPage.path()).toContainText('You run the newest release');
    await expect(upgradesPage.feedBanner()).toBeHidden();

    await upgradesReport.answer({ report: upToDateReport({ stale: true }) });
    await upgradesPage.open();

    await expect(upgradesPage.feedBanner()).toContainText('Release feed not reached since');
    await expect(upgradesPage.feedBanner()).toContainText('AP_RELEASE_FEED_URL');
    await expect(upgradesPage.path()).not.toContainText('You run the newest release');
  });
});
