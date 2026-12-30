import { expect, test } from '../../fixtures';
import { accountSettings } from '../../fixtures/account-settings';
import { AccountSettingsPage, isNameSave, isPictureUpload } from '../../pages/account-settings.page';

test.describe('Account settings', { tag: ['@feature:account-settings', '@surface'] }, () => {
  test('account settings opens as a page from the user menu', async ({ page }) => {
    const accountPage = new AccountSettingsPage(page);

    await accountPage.openFromUserMenu();

    await expect(accountPage.detailsCard()).toBeVisible();
  });

  test('name editor blocks invalid names', async ({ page }) => {
    const accountPage = new AccountSettingsPage(page);
    const nameSaves = accountPage.countRequests({ matches: isNameSave });

    await test.step('A dot shows an error while typing, and Save stays off', async () => {
      await accountPage.visit();
      await accountPage.typeName({ firstName: 'Maya.', lastName: 'Rahman' });
      await expect(accountPage.nameEditor().getByText('Names can\'t include "." or "/"', { exact: true })).toBeVisible();
      await expect(accountPage.saveNameButton()).toBeDisabled();
    });

    await test.step('An empty first name shows its own error', async () => {
      await accountPage.nameEditor().getByLabel('First name', { exact: true }).fill('');
      await expect(accountPage.nameEditor().getByText('Enter your first name', { exact: true })).toBeVisible();
      await expect(accountPage.saveNameButton()).toBeDisabled();
    });

    await test.step('A valid name turns Save on, and nothing was sent', async () => {
      await accountPage.nameEditor().getByLabel('First name', { exact: true }).fill(accountSettings.uniqueName());
      await expect(accountPage.saveNameButton()).toBeEnabled();
      expect(nameSaves()).toBe(0);
    });
  });

  test('cancelling a picture preview uploads nothing', async ({ page }) => {
    const accountPage = new AccountSettingsPage(page);
    const uploads = accountPage.countRequests({ matches: isPictureUpload });

    await accountPage.visit();
    await accountPage.choosePicture({ file: accountSettings.picture() });
    await accountPage.cancelPicture();

    expect(uploads()).toBe(0);
  });
});
