import { ErrorCode } from '@activepieces/core-utils';
import { t } from 'i18next';

import { HttpError } from '@/lib/api';

const REJECTION_MESSAGE = 'captchaVerificationFailed';

function isRejection(error: HttpError): boolean {
  const body = error.response?.data as
    | { code?: ErrorCode; params?: { message?: string } }
    | undefined;
  return (
    body?.code === ErrorCode.VALIDATION &&
    body?.params?.message === REJECTION_MESSAGE
  );
}

function rejectionMessage(): string {
  return t('That verification expired. Please try again.');
}

export const captchaUtils = { isRejection, rejectionMessage };
