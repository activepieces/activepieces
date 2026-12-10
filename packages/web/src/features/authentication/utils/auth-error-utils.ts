import { ErrorCode } from '@activepieces/core-utils';
import { t } from 'i18next';

import { HttpError, api } from '@/lib/api';

import { captchaUtils } from './captcha-utils';

function codeOf(error: HttpError | Error): string | undefined {
  if (!api.isError(error)) {
    return undefined;
  }
  return (error.response?.data as { code?: string } | undefined)?.code;
}

function messageFor(code: string | undefined): string {
  switch (code) {
    case ErrorCode.INVALID_CREDENTIALS:
      return t('Wrong email or password. Check both and try again.');
    case ErrorCode.USER_IS_INACTIVE:
      return t('This account is deactivated. Ask your admin to turn it on.');
    case ErrorCode.DOMAIN_NOT_ALLOWED:
      return t("This email domain isn't allowed. Use your work email.");
    case ErrorCode.EMAIL_AUTH_DISABLED:
      return t('Email sign-in is turned off. Use another sign-in method.');
    case ErrorCode.SIGN_IN_METHOD_NOT_ALLOWED:
      return t(
        "Your organization doesn't allow this sign-in method. Use another one.",
      );
    case ErrorCode.USER_NOT_FOUND_ON_PLATFORM:
      return t("Your account isn't set up here. Ask your admin to invite you.");
    case ErrorCode.INVITATION_ONLY_SIGN_UP:
      return t('You need an invitation to sign up. Ask your admin for one.');
    case ErrorCode.EXISTING_USER:
      return t('An account with this email already exists. Sign in instead.');
    case ErrorCode.INVALID_OTP:
      return t('That code is wrong or expired. Try again or send a new one.');
    default:
      return t("Couldn't complete that. Try again in a moment.");
  }
}

function message(error: HttpError | Error): string {
  if (api.isError(error) && captchaUtils.isRejection(error)) {
    return captchaUtils.rejectionMessage();
  }
  return messageFor(codeOf(error));
}

export const authErrorUtils = { code: codeOf, message };
