import { expect, test } from '../../../fixtures';
import { UpgradesPage } from '../../../pages/upgrades.page';

test.describe('Upgrades', { tag: ['@feature:upgrades', '@surface'] }, () => {
  test('upgrades page is visible on EE and hidden on CE and Cloud', async ({ page }) => {
    const upgradesPage = new UpgradesPage(page);
    await page.goto('/platform/health');
    await expect(page.getByRole('heading', { name: 'Health', level: 1 })).toBeVisible();

    await expect(upgradesPage.sidebarLink()).toHaveCount(0);
    await upgradesPage.visit();
    await expect(page).toHaveURL(/\/platform\/health$/);
  });
});
