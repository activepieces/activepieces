import { isNil } from '@activepieces/core-utils';
import { PlatformBillingInformation } from '@activepieces/shared';
import dayjs from 'dayjs';
import { t } from 'i18next';
import { Clock } from 'lucide-react';

import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

import { billingUtils, CreditsResetLine } from '../../utils/billing-utils';

const CARD_DATE_FORMAT = 'D MMM YYYY, h:mm A';

export const CreditsCard = ({
  info,
  className,
  footerExtra,
}: CreditsCardProps) => {
  const { plan, usage } = info;
  const remaining = usage.creditsRemaining;
  const isUnlimited = isNil(remaining);
  const total = plan.includedCredits;
  const used = isUnlimited ? usage.creditsUsed : Math.max(0, total - remaining);
  const percentUsed = billingUtils.percentUsed({
    used,
    total: isUnlimited ? null : total,
  });
  const footer = resolveFooter(info);
  const switchesToPlanName =
    info.scheduledPlanName ??
    (info.hasPaymentMethod ? info.autumnPlanName : t('Free'));

  return (
    <div className={cn('flex flex-col rounded-xl border bg-panel', className)}>
      <div className="flex flex-col gap-3 p-5">
        <span className="text-sm text-gray-11">
          {isUnlimited ? t('Credits used') : t('Included in plan')}
        </span>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-baseline gap-2">
            <span
              data-testid="billing-credits-amount"
              className="text-3xl font-semibold text-gray-12"
            >
              {Math.floor(isUnlimited ? used : total).toLocaleString()}
            </span>
            <span className="text-sm text-gray-11">{t('credits')}</span>
          </div>
        </div>
        {!isUnlimited && (
          <>
            <Progress value={percentUsed} usage />
            <span
              data-testid="billing-credits-remaining"
              className="text-sm text-gray-11"
            >
              {t('{amount} remaining', {
                amount: Math.floor(remaining).toLocaleString(),
              })}
            </span>
          </>
        )}
      </div>
      {!isNil(footer) && (
        <div className="flex flex-col gap-1 border-t px-5 py-4 text-sm text-gray-11">
          <div className="flex items-center gap-2">
            <Clock className="size-4 shrink-0" />
            <span>
              {footer.label}{' '}
              <span className="font-semibold text-gray-12">{footer.value}</span>
            </span>
          </div>
          {!isNil(info.trialEndsAt) && !isNil(switchesToPlanName) && (
            <span className="pl-6">
              {t('Then switches to the {plan} plan', {
                plan: switchesToPlanName,
              })}
            </span>
          )}
        </div>
      )}
      {footerExtra}
    </div>
  );
};

function resolveFooter(
  info: PlatformBillingInformation,
): CreditsResetLine | null {
  if (!isNil(info.trialEndsAt)) {
    return {
      label: t('Trial ends'),
      value: dayjs(info.trialEndsAt).format(CARD_DATE_FORMAT),
    };
  }
  return billingUtils.resolveCreditsReset({
    creditsNextResetAt: info.usage.creditsNextResetAt,
    creditsResetInterval: info.creditsResetInterval,
    nextBillingDate: info.nextBillingDate,
    dateFormat: CARD_DATE_FORMAT,
  });
}

type CreditsCardProps = {
  info: PlatformBillingInformation;
  className?: string;
  footerExtra?: React.ReactNode;
};
