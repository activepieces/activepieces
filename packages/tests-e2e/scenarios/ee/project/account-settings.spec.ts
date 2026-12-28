import { accountSettings, expect, test } from '../../../fixtures/account-settings';
import { e2eApi } from '../../../fixtures/api';

test.describe('Account settings', { tag: '@feature:account-settings' }, () => {
  test('user edits their name', async ({ memberAccount }) => {
    const { accountPage } = memberAccount;
    const firstName = accountSettings.uniqueName();
    const lastName = accountSettings.uniqueName();

    await test.step('Save a new name through the form', async () => {
      await accountPage.visit();
      await accountPage.editName({ firstName, lastName });
      await accountPage.expectName({ fullName: `${firstName} ${lastName}` });
    });

    await test.step('The name stays after a reload and is saved on the server', async () => {
      await accountPage.page.reload();
      await accountPage.expectName({ fullName: `${firstName} ${lastName}` });
      expect(await memberAccount.readUser()).toMatchObject({ firstName, lastName });
    });
  });

  test('user previews and saves a new profile picture', async ({ memberAccount }) => {
    const { accountPage } = memberAccount;

    await accountPage.visit();
    await accountPage.choosePicture({ file: accountSettings.picture() });
    await accountPage.savePicture();

    expect((await memberAccount.readUser()).imageUrl).not.toBeNull();
  });

  test('scim user cannot edit their name', async ({ request, session, cleanup, member, memberAccount }) => {
    const { accountPage } = memberAccount;

    await test.step('The admin marks the member as managed by SCIM', async () => {
      await accountSettings.markManagedByScim({ request, session, cleanup, userId: member.userId, email: member.email });
    });

    await test.step('The member sees no Edit for their name', async () => {
      await accountPage.visit();
      await expect(accountPage.detailsCard()).toBeVisible();
      await expect(accountPage.editNameButton()).toHaveCount(0);
    });

    await test.step('The server refuses the member\'s name change', async () => {
      const status = await e2eApi.callApiStatus({
        request,
        session: memberAccount.session,
        method: 'POST',
        path: '/api/v1/users/me/name',
        data: { firstName: 'Maya', lastName: 'Rahman' },
      });
      expect(status).toBe(403);
    });
  });

  test('email cannot be changed on self-hosted', async ({ request, member, memberAccount }) => {
    const { accountPage } = memberAccount;

    await test.step('The member sees their email with no Change', async () => {
      await accountPage.visit();
      await accountPage.expectEmail({ email: member.email });
      await expect(accountPage.changeEmailButton()).toHaveCount(0);
    });

    await test.step('The server does not serve the email change', async () => {
      const status = await e2eApi.callApiStatus({
        request,
        session: memberAccount.session,
        method: 'POST',
        path: '/api/v1/users/me/email-change/check',
        data: {},
      });
      expect(status).toBe(404);
    });
  });
});
