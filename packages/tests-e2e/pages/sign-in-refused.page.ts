import { expect } from '@playwright/test';
import { AuthenticationPage } from './authentication.page';

export class SignInRefusedPage extends AuthenticationPage {
  async fakeRefusal(params: { endpoint?: RefusedEndpoint; refusal: RefusalParams }) {
    await this.page.route(`**${REFUSED_PATHS[params.endpoint ?? 'sign-in']}`, (route) =>
      route.fulfill({
        status: 403,
        json: { code: 'SIGN_IN_METHOD_NOT_ALLOWED', params: params.refusal },
      }),
    );
  }

  async enableEmailCode() {
    await this.page.route('**/api/v1/flags', async (route) => {
      const response = await route.fetch();
      const flags = await response.json();
      await route.fulfill({
        response,
        json: { ...flags, EMAIL_CODE_AUTH_ENABLED: true, SMTP_CONFIGURED: true, TURNSTILE_SITE_KEY: null },
      });
    });
    await this.page.route(`**${OTP_REQUEST_PATH}`, (route) => route.fulfill({ status: 200, body: '' }));
  }

  async submitEmailCode(params: { email: string }) {
    await this.page.goto(this.url);
    await this.page.getByTestId('auth-email').fill(params.email);
    await this.page.getByTestId('auth-continue').click();
    await this.page.getByTestId('auth-code').waitFor();
    await this.page.keyboard.type(FAKE_CODE);
  }

  async submitSignUp(params: { urlEmail: string; email: string; password: string }) {
    await this.page.goto(`${this.signUpUrl}?email=${encodeURIComponent(params.urlEmail)}`);
    const signUpEmail = this.page.getByTestId('sign-up-email');
    const usePassword = this.page.getByTestId('auth-use-password');
    await signUpEmail.or(usePassword).waitFor();
    if (await usePassword.isVisible()) {
      await usePassword.click();
    }
    await this.page.getByTestId('sign-up-first-name').fill('Refused');
    await this.page.getByTestId('sign-up-last-name').fill('Person');
    await signUpEmail.fill(params.email);
    await this.page.getByTestId('sign-up-password').fill(params.password);
    await this.page.getByTestId('sign-up-button').click();
  }

  async returnFromGoogle() {
    const state = encodeURIComponent(
      JSON.stringify({ activepiecesLogin: 'true', providerName: 'google', from: '/' }),
    );
    await this.page.goto(`/redirect?code=${FAKE_CODE}&state=${state}`);
  }

  heading(name: string) {
    return this.page.getByRole('heading', { name });
  }

  message() {
    return this.page.getByTestId('auth-refused-message');
  }

  adminNote() {
    return this.page.getByTestId('auth-refused-admin-note');
  }

  emailRow() {
    return this.page.getByTestId('auth-refused-email');
  }

  methodButton(name: 'Continue with SSO' | 'Continue with email') {
    return this.page.getByRole('button', { name });
  }

  contactSupport() {
    return this.page.getByRole('link', { name: 'Contact support' });
  }

  ssoEmail() {
    return this.page.getByTestId('saml-login-email');
  }

  signUpEmail() {
    return this.page.getByTestId('sign-up-email');
  }

  async goBack() {
    await this.page.getByRole('button', { name: 'Back', exact: true }).click();
  }

  signInEmail() {
    return this.page.getByTestId('auth-email').or(this.page.getByTestId('sign-in-email'));
  }

  async expectEmailKept(email: string) {
    await expect(this.signInEmail()).toHaveValue(email);
  }
}

const REFUSED_PATHS = {
  'sign-in': '/api/v1/authentication/sign-in',
  'sign-up': '/api/v1/authentication/sign-up',
  'email-code': '/api/v1/authentication/otp/verify',
  google: '/api/v1/authn/federated/claim',
};
const OTP_REQUEST_PATH = '/api/v1/authentication/otp/request';
const FAKE_CODE = '123456';

type RefusedEndpoint = keyof typeof REFUSED_PATHS;

type RefusalParams =
  | { platformName: string; allowedMethods: ('EMAIL' | 'GOOGLE' | 'SAML')[] }
  | Record<string, never>;
