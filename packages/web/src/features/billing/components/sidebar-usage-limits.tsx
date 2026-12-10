import { isNil } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  SelfServeTrialInfo,
  SelfServeTrialState,
} from '@activepieces/shared';
import { t } from 'i18next';
import { SquareArrowOutUpRight } from 'lucide-react';
import React, { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { StatusBadge } from '@/components/custom/status-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { projectCollectionUtils } from '@/features/projects';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { CreditsSeverity } from '@/lib/statuses';

import { billingQueries } from '../hooks/billing-hooks';
import { useCreditsUsage } from '../hooks/use-credits-usage';
import { billingUtils } from '../utils/billing-utils';

import { CreditsActionButton } from './credits-action-button';
import { SeatGraceLine, SelfServeTrialLine } from './self-serve-trial-sidebar';

export const SidebarUsageLimits = React.memo(
  ({
    onlyWhenRelevant = false,
    inMenu = false,
  }: {
    onlyWhenRelevant?: boolean;
    inMenu?: boolean;
  }) => {
    const frame = inMenu
      ? 'flex w-full flex-col gap-2'
      : 'flex w-full flex-col gap-2 rounded-md border bg-gray-1 p-2.5';
    const { project } = projectCollectionUtils.useCurrentProject();
    const {
      platformId,
      usage,
      isPlatformAdmin,
      isPaid,
      creditsRemaining,
      isUnlimited,
      percentUsed,
      severity,
    } = useCreditsUsage();
    const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
    const { platform } = platformHooks.useCurrentPlatform();
    const noticeLine = resolveNoticeLine(platform.selfServeTrial);

    const inWarning = !isUnlimited && severity !== CreditsSeverity.DEFAULT;
    const canManage = isPlatformAdmin && inWarning;
    const needsSubscription = canManage && isPaid;

    const { data: info } = billingQueries.usePlatformSubscription(
      platformId,
      needsSubscription,
    );

    if (edition === ApEdition.COMMUNITY) {
      return null;
    }

    if (onlyWhenRelevant && !inWarning && isNil(noticeLine)) {
      return null;
    }

    if (isNil(authenticationSession.getProjectId())) {
      return null;
    }

    if (isNil(project) || isNil(usage)) {
      return (
        <div className={frame}>
          <div className="flex items-center justify-between">
            <Skeleton className="w-24 h-4" />
            <Skeleton className="w-14 h-4" />
          </div>
          <Skeleton className="w-20 h-3" />
        </div>
      );
    }

    if (isNil(creditsRemaining)) {
      return isNil(noticeLine) ? null : (
        <div className={frame}>
          {noticeLine}
        </div>
      );
    }

    const creditsText = billingUtils.formatCredits(creditsRemaining);
    const resetLine = billingUtils.resolveCreditsReset({
      creditsNextResetAt: usage.creditsNextResetAt,
      creditsResetInterval: info?.creditsResetInterval,
      nextBillingDate: info?.nextBillingDate,
    });
    return (
      <div className={frame}>
        {!isNil(noticeLine) && (
          <div className="flex border-b border-gray-5 pb-2">{noticeLine}</div>
        )}
        <div className="flex h-5 items-center justify-between gap-2">
          <div className="flex items-baseline gap-1 min-w-0">
            <span className="text-sm font-semibold truncate">
              {creditsText}
            </span>
            <span className="text-xs text-gray-11">{t('credits')}</span>
          </div>
          <StatusBadge
            status={severity}
            text={t('{percent}% used', { percent: percentUsed })}
          />
        </div>
        <div className="flex min-h-5 flex-wrap items-center gap-x-2">
          {!isNil(resetLine) && (
            <span className="text-xs text-gray-11">
              {resetLine.label} {resetLine.value}
            </span>
          )}
          <span className="grow"></span>
          {isPlatformAdmin && !inMenu && (
            <Link to="/platform/billing" className="shrink-0">
              <Button variant="link" size="xs">
                {t('Billing')} <SquareArrowOutUpRight />
              </Button>
            </Link>
          )}
        </div>
        {canManage && !inMenu && <CreditsActionButton className="w-full" />}
      </div>
    );
  },
);

SidebarUsageLimits.displayName = 'SidebarUsageLimits';

function resolveNoticeLine(trial: SelfServeTrialInfo | undefined): ReactNode {
  const graceEndsAt = trial?.seatGraceEndsAt;
  if (trial?.state === SelfServeTrialState.ACTIVE) {
    return <SelfServeTrialLine endsAt={trial.endsAt} />;
  }
  return isNil(graceEndsAt) ? null : <SeatGraceLine endsAt={graceEndsAt} />;
}
