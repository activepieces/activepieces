import { isNil } from '@activepieces/core-utils';
import {
  ApEdition,
  CreditsBillableFeature,
  PlanName,
  PlatformBillingInformation,
  PlatformPlan,
  InvitationStatus,
  UserStatus,
} from '@activepieces/shared';
import dayjs from 'dayjs';
import { t } from 'i18next';

import { formatUtils } from '@/lib/format-utils';
import { CreditsSeverity } from '@/lib/statuses';

const DAILY_RESET_INTERVAL = 'day';

const MINUTES_PER_HOUR = 60;

const CREDITS_WARNING_PERCENT = 70;

const CREDITS_DANGER_PERCENT = 90;

const COMPACT_CREDITS_FROM = 1_000_000;

function formatDate(date: dayjs.ConfigType): string {
  return dayjs(date).format(BILLING_DATE_FORMAT);
}

function isPaidPlan(planName: string | null | undefined): planName is string {
  return !isNil(planName) && planName !== PlanName.FREE;
}

function planDisplayName(info: PlanDisplayNameInfo | undefined): string {
  const name =
    info?.autumnPlanName ??
    (info && isPaidPlan(info.plan.plan) ? info.plan.plan : t('Free'));
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function isYearlyPlan(info: IsYearlyPlanInfo): boolean {
  if (info.planInterval === 'one_off') {
    return info.creditsResetInterval === 'year';
  }
  return info.planInterval === 'year';
}

function percentUsed({ used, total }: PercentUsedParams): number {
  if (isNil(total) || total <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((used / total) * 100));
}

function creditsSeverity(percent: number): CreditsSeverity {
  if (percent >= CREDITS_DANGER_PERCENT) {
    return CreditsSeverity.ERROR;
  }
  if (percent >= CREDITS_WARNING_PERCENT) {
    return CreditsSeverity.WARNING;
  }
  return CreditsSeverity.DEFAULT;
}

function formatCredits(credits: number): string {
  const wholeCredits = Math.floor(credits);
  return wholeCredits >= COMPACT_CREDITS_FROM
    ? formatUtils.formatNumberCompact(wholeCredits)
    : formatUtils.formatNumber(wholeCredits);
}

function shouldShowCreditsAlert({
  edition,
  isEmbedded,
  isProjectRoute,
  isUnlimited,
  isBillingEnforced,
  severity,
  isDismissalActive,
}: ShouldShowCreditsAlertParams): boolean {
  if (isEmbedded || !isProjectRoute || edition === ApEdition.COMMUNITY) {
    return false;
  }
  if (
    isUnlimited ||
    !isBillingEnforced ||
    severity === CreditsSeverity.DEFAULT
  ) {
    return false;
  }
  return severity === CreditsSeverity.ERROR || !isDismissalActive;
}

function resolveCreditsAction({
  isPaid,
  info,
}: ResolveCreditsActionParams): CreditsAction {
  if (!isPaid) {
    return { kind: 'upgrade' };
  }
  if (isNil(info)) {
    return { kind: 'unknown' };
  }
  if (!isNil(info.trialEndsAt)) {
    return { kind: 'upgrade' };
  }
  return isNil(info.creditsFeature)
    ? { kind: 'unknown' }
    : { kind: 'auto-recharge', feature: info.creditsFeature };
}

function resolveSeatCap(info: PlatformBillingInformation): SeatCap {
  const limit = info.plan.usersLimit ?? null;
  const scheduledCap = info.plan.scheduledUsersLimit ?? null;
  const capBinds =
    !isNil(scheduledCap) && (isNil(limit) || scheduledCap < limit);
  return {
    capBinds,
    scheduledCap,
    effectiveLimit: capBinds ? scheduledCap : limit,
    scheduledPlanName: info.scheduledPlanName ?? t('Free'),
    switchDate: formatDate(info.cancelAt),
  };
}

function scheduledCapNotice(info: PlatformBillingInformation): string {
  const { scheduledPlanName, switchDate } = resolveSeatCap(info);
  return t(
    "You're downgrading to the {plan} plan on {date} — the seat limit shown comes from your scheduled plan.",
    { plan: scheduledPlanName, date: switchDate },
  );
}

function resolveCreditsReset({
  dateFormat = BILLING_DATE_FORMAT,
  ...params
}: CreditsResetParams & { dateFormat?: string }): CreditsResetLine | null {
  const reset = resolveResetMoment(params);
  if (isNil(reset)) {
    return null;
  }
  if (reset.resetsDaily) {
    return { label: t('Resets in'), value: formatTimeUntil(reset.at) };
  }
  return { label: t('Resets on'), value: dayjs(reset.at).format(dateFormat) };
}

function resolveResetMoment({
  creditsNextResetAt,
  creditsResetInterval,
  nextBillingDate,
}: CreditsResetParams): { at: string; resetsDaily: boolean } | null {
  const at = creditsNextResetAt ?? nextBillingDate;
  if (isNil(at)) {
    return null;
  }
  return { at, resetsDaily: creditsResetInterval === DAILY_RESET_INTERVAL };
}

function formatTimeUntil(value: string): string {
  const minutes = Math.max(0, dayjs(value).diff(dayjs(), 'minute'));
  if (minutes < 1) {
    return t('less than a minute');
  }
  if (minutes < MINUTES_PER_HOUR) {
    return t('{count, plural, =1 {1 minute} other {# minutes}}', {
      count: minutes,
    });
  }
  return t('{count, plural, =1 {1 hour} other {# hours}}', {
    count: Math.floor(minutes / MINUTES_PER_HOUR),
  });
}

function reservedSeats({
  users,
  invitations,
  now = new Date(),
}: {
  users: { email: string; status: UserStatus }[];
  invitations: {
    email: string;
    status: InvitationStatus;
    updated: string;
  }[];
  now?: Date;
}): number {
  const active = users.filter((user) => user.status === UserStatus.ACTIVE);
  const existingUserEmails = new Set(
    users.map((user) => user.email.toLowerCase()),
  );
  const cutoff = dayjs(now).subtract(INVITATION_RESERVATION_DAYS, 'day');
  const pending = new Set(
    invitations
      .filter(
        (invitation) =>
          RESERVING_STATUSES.includes(invitation.status) &&
          dayjs(invitation.updated).isAfter(cutoff),
      )
      .map((invitation) => invitation.email.toLowerCase())
      .filter((email) => !existingUserEmails.has(email)),
  );
  return active.length + pending.size;
}

export const seatUtils = { reservedSeats };

const INVITATION_RESERVATION_DAYS = 7;

const RESERVING_STATUSES = [
  InvitationStatus.PENDING,
  InvitationStatus.ACCEPTED,
];

export const billingUtils = {
  formatDate,
  isPaidPlan,
  planDisplayName,
  isYearlyPlan,
  percentUsed,
  creditsSeverity,
  formatCredits,
  shouldShowCreditsAlert,
  resolveCreditsAction,
  resolveSeatCap,
  scheduledCapNotice,
  resolveCreditsReset,
};

const BILLING_DATE_FORMAT = 'MMM D, YYYY';

export const enterpriseDocs = {
  switchToEnterpriseUrl:
    'https://www.activepieces.com/docs/install/configuration/overview#enterprise-edition-optional',
};

export const enterpriseMotion = {
  appear:
    'animate-in fade-in-0 slide-in-from-bottom-1 duration-200 ease-expand-out motion-reduce:animate-none',
  swap: 'animate-in fade-in-0 duration-200 ease-expand-out motion-reduce:animate-none',
};

export type PlanDisplayNameInfo = Pick<
  PlatformBillingInformation,
  'autumnPlanName'
> & {
  plan: Pick<PlatformPlan, 'plan'>;
};

export type IsYearlyPlanInfo = Pick<
  PlatformBillingInformation,
  'planInterval' | 'creditsResetInterval'
>;

export type ShouldShowCreditsAlertParams = {
  edition: ApEdition | null | undefined;
  isEmbedded: boolean;
  isProjectRoute: boolean;
  isUnlimited: boolean;
  isBillingEnforced: boolean;
  severity: CreditsSeverity;
  isDismissalActive: boolean;
};

export type CreditsAction =
  | { kind: 'unknown' }
  | { kind: 'upgrade' }
  | { kind: 'auto-recharge'; feature: CreditsBillableFeature };

export type ResolveCreditsActionParams = {
  isPaid: boolean;
  info:
    | Pick<PlatformBillingInformation, 'trialEndsAt' | 'creditsFeature'>
    | undefined;
};

export type PercentUsedParams = {
  used: number;
  total: number | null | undefined;
};

export type SeatCap = {
  capBinds: boolean;
  scheduledCap: number | null;
  effectiveLimit: number | null;
  scheduledPlanName: string;
  switchDate: string;
};

export type CreditsResetParams = {
  creditsNextResetAt: string | null | undefined;
  creditsResetInterval: string | null | undefined;
  nextBillingDate: string | null | undefined;
};

export type CreditsResetLine = {
  label: string;
  value: string;
};
