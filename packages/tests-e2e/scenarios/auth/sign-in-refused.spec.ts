import { expect, test } from '../../fixtures';
import { DEFAULT_EMAIL } from '../../global-setup';
import { SignInRefusedPage } from '../../pages/sign-in-refused.page';

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Sign-in refused', { tag: ['@feature:sign-in-refused', '@surface'] }, () => {
  test('refused sign-in offers the allowed methods', async ({ page }) => {
    const refusedPage = new SignInRefusedPage(page);
    await refusedPage.fakeRefusal({ refusal: { platformName: PLATFORM_NAME, allowedMethods: ['SAML', 'EMAIL'] } });

    await refusedPage.signIn({ email: EMAIL, password: PASSWORD });

    await expect(refusedPage.heading('Sign in another way')).toBeVisible();
    await expect(refusedPage.message()).toHaveText(
      `${PLATFORM_NAME} doesn't allow signing in with email. Use one of the methods below instead.`,
    );
    await expect(refusedPage.emailRow()).toHaveValue(EMAIL);
    await expect(refusedPage.methodButton('Continue with SSO')).toBeVisible();
    await refusedPage.methodButton('Continue with email').click();
    await refusedPage.expectEmailKept(EMAIL);
  });

  test('refused sign-in with no details only offers back to sign in', async ({ page }) => {
    const refusedPage = new SignInRefusedPage(page);
    await refusedPage.fakeRefusal({ refusal: {} });

    await refusedPage.signIn({ email: EMAIL, password: PASSWORD });

    await expect(refusedPage.heading("You can't sign in this way")).toBeVisible();
    await expect(refusedPage.emailRow()).toBeHidden();
    await expect(refusedPage.methodButton('Continue with SSO')).toBeHidden();
    await expect(refusedPage.methodButton('Continue with email')).toBeHidden();
    await refusedPage.goBack();
    await refusedPage.expectEmailKept(EMAIL);
  });

  test('refused sign-up says sign up and keeps the email on back', async ({ page }) => {
    const refusedPage = new SignInRefusedPage(page);
    await refusedPage.fakeRefusal({ endpoint: 'sign-up', refusal: {} });

    await refusedPage.submitSignUp({ urlEmail: INVITED_EMAIL, email: EMAIL, password: PASSWORD });

    await expect(refusedPage.heading("You can't sign up this way")).toBeVisible();
    await refusedPage.goBack();
    await expect(refusedPage.signUpEmail()).toHaveValue(EMAIL);
  });

  test('refused Google sign-in shows the methods and is gone after a reload', async ({ page }) => {
    const refusedPage = new SignInRefusedPage(page);
    await refusedPage.fakeRefusal({
      endpoint: 'google',
      refusal: { platformName: PLATFORM_NAME, allowedMethods: ['SAML', 'EMAIL'] },
    });

    await refusedPage.returnFromGoogle();

    await expect(refusedPage.heading('Sign in another way')).toBeVisible();
    await expect(refusedPage.message()).toHaveText(
      `${PLATFORM_NAME} doesn't allow signing in with Google. Use one of the methods below instead.`,
    );
    await expect(refusedPage.emailRow()).toBeHidden();
    await page.reload();
    await expect(refusedPage.signInEmail()).toBeVisible();
    await expect(refusedPage.heading('Sign in another way')).toBeHidden();
  });
});

const PLATFORM_NAME = 'E2E Refusing Corp';
const EMAIL = process.env.E2E_EMAIL ?? DEFAULT_EMAIL;
const PASSWORD = 'E2e-Refused-Pass-1!';
const INVITED_EMAIL = 'invited@e2e-refusing-corp.com';
