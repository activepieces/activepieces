import { ErrorCode, isNil } from '@activepieces/core-utils';
import {
  EmailChangeAddressRefusal,
  EmailChangeAddressRefusalReason,
  EmailChangeBlockedPlatform,
  EmailChangeBlockedReason,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ReactNode } from 'react';
import { Trans } from 'react-i18next';

import { api } from '@/lib/api';

import { EMPHASIS } from './change-email-header';
import { emailChangeUtils } from './email-change-utils';

function reportBlocked({
  error,
  onBlocked,
}: {
  error: Error;
  onBlocked: (blockedBy: EmailChangeBlockedPlatform[]) => void;
}) {
  const blockedBy = emailChangeUtils.parseBlockedBy(error);
  if (
    api.isApError(error, ErrorCode.EMAIL_CHANGE_NOT_ALLOWED) &&
    !isNil(blockedBy)
  ) {
    onBlocked(blockedBy);
  }
}

function requestCodeRefusal(error: Error | null) {
  if (!api.isApError(error, ErrorCode.EMAIL_CHANGE_ADDRESS_NOT_ALLOWED)) {
    return undefined;
  }
  return emailChangeUtils.parseRefusalParams(error);
}

function requestCodeErrorMessage(error: Error | null): string | null {
  if (isNil(error)) {
    return null;
  }
  if (api.isApError(error, ErrorCode.EMAIL_CHANGE_TOO_MANY_CODES)) {
    return emailChangeUtils.parseTooManyCodesLimit(error) === 'RESEND_COOLDOWN'
      ? t('Wait a minute before requesting another code.')
      : t('Too many codes were sent to this address. Try again in an hour.');
  }
  if (api.isApError(error, ErrorCode.EXISTING_USER)) {
    return t('This email is already in use.');
  }
  if (api.isApError(error, ErrorCode.EMAIL_CHANGE_NOT_ALLOWED)) {
    return t("Your email can't be changed here.");
  }
  if (api.isApError(error, ErrorCode.EMAIL_CHANGE_ADDRESS_NOT_ALLOWED)) {
    const refusal = emailChangeUtils.parseRefusalParams(error);
    return (
      (isNil(refusal) ? null : refusalMessage(refusal)) ??
      t("This address can't be used. Try a different one.")
    );
  }
  return t("Couldn't send the code. Try again.");
}

function confirmErrorMessage(error: Error | null): string | null {
  if (isNil(error)) {
    return null;
  }
  if (api.isApError(error, ErrorCode.INVALID_OTP)) {
    return t('That code is wrong or has expired.');
  }
  if (api.isApError(error, ErrorCode.EXISTING_USER)) {
    return t('This email is already in use.');
  }
  if (api.isApError(error, ErrorCode.EMAIL_CHANGE_BUSY)) {
    return t('Another change is in progress. Try again in a moment.');
  }
  if (api.isApError(error, ErrorCode.EMAIL_CHANGE_NOT_ALLOWED)) {
    return t("Your email can't be changed here.");
  }
  return t("Couldn't change your email. Try again.");
}

function refusalMessage({
  reason,
  platformName,
  domainToAdd,
}: EmailChangeAddressRefusal): string | null {
  switch (reason) {
    case EmailChangeAddressRefusalReason.SAME_AS_CURRENT:
      return t("That's already your email.");
    case EmailChangeAddressRefusalReason.TAKEN:
      return t('This email is already in use.');
    case EmailChangeAddressRefusalReason.PLATFORM_WOULD_GOVERN:
      return t('{platformName} would manage your account with this email.', {
        platformName: platformName ?? '',
      });
    case EmailChangeAddressRefusalReason.DOMAIN_NOT_ALLOWED:
      return t(
        'Add {domain} to the allowed domains of {platformName} first, then come back to change your email.',
        { domain: domainToAdd ?? '', platformName: platformName ?? '' },
      );
    case EmailChangeAddressRefusalReason.UNDELIVERABLE_OR_THROWAWAY:
      return t("Throwaway address. Use one you'll keep.");
    case EmailChangeAddressRefusalReason.INVALID_FORMAT:
      return null;
  }
}

function blockedReasonText({
  platformName,
  reason,
}: EmailChangeBlockedPlatform): ReactNode {
  switch (reason) {
    case EmailChangeBlockedReason.MANAGED:
      return (
        <Trans
          i18nKey="<b>{platformName}</b> manages your account."
          values={{ platformName }}
          components={EMPHASIS}
        />
      );
    case EmailChangeBlockedReason.ENTERPRISE:
      return (
        <Trans
          i18nKey="You're in <b>{platformName}</b>, which is on Enterprise."
          values={{ platformName }}
          components={EMPHASIS}
        />
      );
    case EmailChangeBlockedReason.ENTERPRISE_TRIAL:
      return (
        <Trans
          i18nKey="You're in <b>{platformName}</b>, which is on the Enterprise Trial."
          values={{ platformName }}
          components={EMPHASIS}
        />
      );
    case EmailChangeBlockedReason.TEAM_NOT_OWNER:
      return (
        <Trans
          i18nKey="You're a member of <b>{platformName}</b>, a Team platform you don't own."
          values={{ platformName }}
          components={EMPHASIS}
        />
      );
  }
}

export const emailChangeErrors = {
  reportBlocked,
  requestCodeRefusal,
  requestCodeErrorMessage,
  confirmErrorMessage,
  refusalMessage,
  blockedReasonText,
};
