import { checkedReport, E2E_FLOW_ID, E2E_PROJECT_ID, E2E_SECOND_FLOW_ID, expect, pieceMigrationsReport, releaseFeedReport, test, upToDateReport } from '../../../fixtures/upgrades';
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

    await upgradesPage.recheck();

    await expect(upgradesPage.refreshMessage()).toHaveText('Checked less than a minute ago');
  });

  test('every breaking change between the running and the target version appears under Breaking changes', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: releaseFeedReport() });
    const upgradesPage = new UpgradesPage(page);

    await upgradesPage.open();

    await expect(upgradesPage.needsReview().getByTestId('upgrades-report-row')).toHaveCount(2);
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
    await expect(page.getByTestId('upgrades-recheck')).toBeVisible();
    await expect(upgradesPage.path()).not.toContainText('You run the newest release');
  });

  test('a breaking change whose check matches moves to Before you upgrade', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: checkedReport() });
    const upgradesPage = new UpgradesPage(page);

    await upgradesPage.open();

    const before = upgradesPage.beforeYouUpgrade();
    await expect(before.getByTestId('upgrades-report-row')).toHaveCount(2);
    await expect(before.getByTestId('upgrades-report-row').filter({ hasText: 'E2E queue variable is renamed' })).toContainText('On the app');
    await expect(before.getByTestId('upgrades-report-row').filter({ hasText: 'E2E sheets trigger skips bulk rows' })).toContainText('1 flow, 1 connection');
    await expect(upgradesPage.migrationsRow()).toContainText('Database changes: 3 migrations at startup, 1 in the background');
    await expect(upgradesPage.migrationsRow()).toContainText('Backup suggested');
    await expect(upgradesPage.migrationsRow()).not.toContainText('Flows may fail');
    await expect(upgradesPage.beforeSummary()).toContainText('2 actions to take first.');
    await expect(upgradesPage.beforeSummary()).toContainText('Covers 3 releases, 0.96.0 to 0.97.0.');
    await expect(upgradesPage.needsReview()).not.toContainText('E2E queue variable is renamed');
  });

  test('a finding expands to its subjects and fix', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: checkedReport() });
    const upgradesPage = new UpgradesPage(page);
    await upgradesPage.open();

    const sheets = upgradesPage.beforeYouUpgrade().getByTestId('upgrades-report-row').filter({ hasText: 'E2E sheets trigger skips bulk rows' });
    await upgradesPage.expandRow(sheets, 'E2E sheets trigger skips bulk rows');

    await expect(sheets.getByRole('link', { name: /in flow "E2E invoices"/ })).toHaveAttribute('href', `/projects/${E2E_PROJECT_ID}/flows/${E2E_FLOW_ID}`);
    await expect(sheets.getByTestId('upgrades-subjects')).toContainText('Connection "E2E sheets" (OAUTH2)');
    await expect(sheets).toContainText('Run the E2E step for e2e-sheets-trigger.');
    await expect(sheets.getByRole('button', { name: 'Mark as done' })).toBeVisible();

    await upgradesPage.expandRow(upgradesPage.migrationsRow(), 'Database changes');
    await expect(upgradesPage.migrationsRow().getByRole('row', { name: /^0\.97\.0/ })).toContainText('3');
    await expect(upgradesPage.migrationsRow().getByTestId('upgrades-backup-suggested')).toContainText("Includes a migration that can't be undone, so if you need to roll back you'll need a backup taken before upgrading.");
    await expect(upgradesPage.migrationsRow().getByTestId('upgrades-going-back')).toContainText('Restore the database backup you took before upgrading');
  });

  test('database changes can be marked done like a breaking change, and stay marked through a re-check', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: checkedReport(), refreshed: checkedReport() });
    const upgradesPage = new UpgradesPage(page);
    await upgradesPage.open();
    const migrations = upgradesPage.migrationsRow();
    await upgradesPage.expandRow(migrations, 'Database changes');

    const marked = page.waitForResponse((response) => response.request().method() === 'POST' && decodeURIComponent(new URL(response.url()).pathname).endsWith('/v1/upgrades/items/built-in/migrations/target/0.97.0/status'));
    await migrations.getByRole('button', { name: 'Mark as done' }).click();
    expect((await marked).status()).toBe(200);

    await expect(migrations).toContainText('Marked as done.');
    await expect(migrations).toContainText('Done');
    await expect(migrations).not.toContainText('Backup suggested');
    await expect(migrations.getByRole('button', { name: 'Reopen' })).toBeVisible();
    await expect(upgradesPage.beforeSummary()).toContainText('2 actions to take first.');

    await upgradesPage.recheck();

    await expect(migrations).toContainText('Marked as done.');
    await expect(migrations.getByRole('button', { name: 'Reopen' })).toBeVisible();
  });

  test('an unsupported check shows under Needs your review', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: checkedReport() });
    const upgradesPage = new UpgradesPage(page);
    await upgradesPage.open();

    const future = upgradesPage.needsReview().getByTestId('upgrades-report-row').filter({ hasText: 'E2E check from a newer release' });
    await upgradesPage.expandRow(future, 'E2E check from a newer release');

    await expect(future).toContainText('This check needs 0.97.0 or later to run here.');
    await expect(future.getByRole('button', { name: 'Not applicable' })).toBeVisible();
    await expect(upgradesPage.needsReview().getByTestId('upgrades-report-row').filter({ hasText: 'E2E breaking change without a check' })).toBeVisible();
    await expect(upgradesPage.beforeYouUpgrade()).not.toContainText('E2E check from a newer release');
  });

  test('a breaking change whose check matches nothing goes to the collapsed not-found section', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: checkedReport() });
    const upgradesPage = new UpgradesPage(page);
    await upgradesPage.open();

    await expect(upgradesPage.notFound()).toContainText('Checked, not found on this instance (1)');
    await expect(upgradesPage.notFound().getByTestId('upgrades-report-row')).toBeHidden();

    await upgradesPage.openNotFound();

    await expect(upgradesPage.notFound().getByTestId('upgrades-report-row')).toHaveCount(1);
    await expect(upgradesPage.notFound()).toContainText('E2E index privilege is missing');
    await expect(upgradesPage.beforeYouUpgrade()).not.toContainText('E2E index privilege is missing');
  });

  test('re-check refreshes the findings', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: checkedReport({ queueVariableSet: false }), refreshed: checkedReport() });
    const upgradesPage = new UpgradesPage(page);
    await upgradesPage.open();
    await upgradesPage.openNotFound();
    await expect(upgradesPage.notFound()).toContainText('E2E queue variable is renamed');

    await upgradesPage.recheck();

    await expect(upgradesPage.beforeYouUpgrade().getByTestId('upgrades-report-row').filter({ hasText: 'E2E queue variable is renamed' })).toContainText('On the app');
    await expect(upgradesPage.notFound()).not.toContainText('E2E queue variable is renamed');
    await expect(upgradesPage.refreshMessage()).toBeHidden();
    await expect(upgradesPage.versionCard().getByTestId('upgrades-recheck')).toHaveCount(0);
  });

  test('piece migrations list the steps an upgrade will move', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: pieceMigrationsReport() });
    const upgradesPage = new UpgradesPage(page);
    await upgradesPage.open();

    const row = upgradesPage.pieceMigrationsRow();
    await expect(row).toContainText('Piece migrations: 3 steps move to newer piece versions');
    await expect(row).toContainText('2 flows, 2 pieces');
    await expect(row).toContainText('Blocks upgrade');
    await upgradesPage.expandRow(row, 'Piece migrations');

    const jira = upgradesPage.pieceMove('Jira Cloud');
    await expect(jira).toContainText('Jira Cloud: 1.1.0 → 1.2.0, 1 step in 1 flow');
    await expect(jira.getByTestId('upgrades-piece-move-missing')).toContainText('1.2.0 is not in this instance’s piece catalogue');
    await expect(jira.getByRole('link', { name: 'E2E tickets' })).toHaveAttribute('href', `/projects/${E2E_PROJECT_ID}/flows/${E2E_SECOND_FLOW_ID}`);
    const sheets = upgradesPage.pieceMove('Google Sheets');
    await expect(sheets).toContainText('Google Sheets: 0.21.4 → 0.21.5, 2 steps in 1 flow');
    await expect(sheets.getByTestId('upgrades-piece-move-missing')).toHaveCount(0);
    await expect(sheets.getByRole('row', { name: /Add row/ })).toContainText('Published and draft');
    await expect(sheets.getByRole('row', { name: /New Row Added/ })).toContainText('Published');
    await expect(sheets.getByRole('link', { name: 'E2E invoices' }).first()).toHaveAttribute('href', `/projects/${E2E_PROJECT_ID}/flows/${E2E_FLOW_ID}`);
    await expect(row).toContainText('Run piece sync before upgrading');
    await expect(upgradesPage.beforeSummary()).toContainText('1 action to take first.');

    await upgradesPage.pickTarget('0.96.0');
    await expect(upgradesPage.pieceMigrationsRow()).toHaveCount(0);
  });

  test('piece migrations marked done stop counting as an action and stay marked through a re-check', async ({ page, upgradesReport }) => {
    await upgradesReport.answer({ report: pieceMigrationsReport() });
    const upgradesPage = new UpgradesPage(page);
    await upgradesPage.open();
    const row = upgradesPage.pieceMigrationsRow();
    await upgradesPage.expandRow(row, 'Piece migrations');

    await row.getByRole('button', { name: 'Mark as done' }).click();

    await expect(row).toContainText('Marked as done.');
    await expect(row).not.toContainText('Blocks upgrade');
    await expect(upgradesPage.beforeSummary()).toContainText('Nothing blocks the upgrade.');

    await upgradesPage.recheck();

    await expect(row.getByRole('button', { name: 'Reopen' })).toBeVisible();
    await expect(upgradesPage.beforeSummary()).toContainText('Nothing blocks the upgrade.');
  });
});
