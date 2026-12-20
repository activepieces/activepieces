import { expect, test } from '../../../fixtures';
import { DEFAULT_EMAIL } from '../../../global-setup';
import { SignInRefusedPage } from '../../../pages/sign-in-refused.page';

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Sign-in refused on Cloud', { tag: ['@feature:sign-in-refused', '@surface'] }, () => {
  test('refused sign-in with no methods shows the admin box', async ({ page }) => {
    const refusedPage = new SignInRefusedPage(page);
    await refusedPage.fakeRefusal({ refusal: { platformName: PLATFORM_NAME, allowedMethods: [] } });

    await refusedPage.signIn({ email: EMAIL, password: PASSWORD });

    await expect(refusedPage.heading('No sign-in method available')).toBeVisible();
    await expect(refusedPage.emailRow()).toHaveValue(EMAIL);
    await expect(refusedPage.adminNote()).toContainText('Turned off every method by mistake?');
    await expect(refusedPage.contactSupport()).toHaveAttribute('href', /^mailto:/);
  });

  test('continue with SSO opens the SSO form with the email filled in', async ({ page }) => {
    const refusedPage = new SignInRefusedPage(page);
    await refusedPage.fakeRefusal({ refusal: { platformName: PLATFORM_NAME, allowedMethods: ['SAML'] } });

    await refusedPage.signIn({ email: EMAIL, password: PASSWORD });
    await refusedPage.methodButton('Continue with SSO').click();

    await expect(refusedPage.ssoEmail()).toHaveValue(EMAIL);
  });

  test('refused emailed code offers the allowed methods', async ({ page }) => {
    const refusedPage = new SignInRefusedPage(page);
    await refusedPage.enableEmailCode();
    await refusedPage.fakeRefusal({
      endpoint: 'email-code',
      refusal: { platformName: PLATFORM_NAME, allowedMethods: ['SAML'] },
    });

    await refusedPage.submitEmailCode({ email: EMAIL });

    await expect(refusedPage.heading('Sign in another way')).toBeVisible();
    await expect(refusedPage.message()).toHaveText(
      `${PLATFORM_NAME} doesn't allow signing in with email. Use the method below instead.`,
    );
    await expect(refusedPage.emailRow()).toHaveValue(EMAIL);
  });
});

const PLATFORM_NAME = 'E2E Refusing Corp';
const EMAIL = process.env.E2E_EMAIL ?? DEFAULT_EMAIL;
const PASSWORD = 'E2e-Refused-Pass-1!';
