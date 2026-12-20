import { expect, test, uniqueReleaseTag } from '../../../fixtures/upgrade-banner';
import { UpgradeBannerPage } from '../../../pages/upgrade-banner.page';

test.describe('Upgrade banner', { tag: ['@feature:upgrade-banner', '@surface'] }, () => {
  test('the admin banner appears when the feed has a newer release and opens the Upgrades page', async ({ page, upgradeBanner }) => {
    const latestTag = uniqueReleaseTag();
    await upgradeBanner.serveNewest({ latestTag });
    const bannerPage = new UpgradeBannerPage(page);

    await bannerPage.open();

    await expect(bannerPage.banner()).toContainText(`${latestTag} is available. See what it changes for this instance.`);
    await expect(bannerPage.sidebarDot()).toBeVisible();
    await bannerPage.review();
    await expect(page).toHaveURL(/\/platform\/upgrades$/);
    await expect(bannerPage.upgradesHeading()).toBeVisible();
    await expect(bannerPage.banner()).toBeHidden();
    await expect(bannerPage.sidebarDot()).toBeVisible();
  });

  test('a dismissed banner stays hidden after reload and comes back for a newer release', async ({ page, upgradeBanner }) => {
    const dismissedTag = uniqueReleaseTag();
    await upgradeBanner.serveNewest({ latestTag: dismissedTag });
    const bannerPage = new UpgradeBannerPage(page);
    await bannerPage.open();
    await expect(bannerPage.banner()).toContainText(`${dismissedTag} is available.`);

    await bannerPage.dismiss();

    await expect(bannerPage.banner()).toBeHidden();
    await bannerPage.reload();
    await expect(bannerPage.sidebarDot()).toBeVisible();
    await expect(bannerPage.banner()).toBeHidden();

    const newerTag = uniqueReleaseTag();
    await upgradeBanner.serveNewest({ latestTag: newerTag });
    await bannerPage.reload();

    await expect(bannerPage.banner()).toContainText(`${newerTag} is available. See what it changes for this instance.`);
  });
});
