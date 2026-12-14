import {
  ApEdition,
  ApFlagId,
  getConcurrentJobsLimitForCloudPlan,
} from '@activepieces/shared';
import { t } from 'i18next';

import { workerGroupsLock } from '@/features/platform-admin';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';

export const projectConcurrentJobs = {
  useSetting() {
    const { platform } = platformHooks.useCurrentPlatform();
    const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
    const { data: rateLimiterEnabled } = flagsHooks.useFlag<boolean>(
      ApFlagId.PROJECT_RATE_LIMITER_ENABLED,
    );
    const { data: defaultLimit } = flagsHooks.useFlag<number>(
      ApFlagId.DEFAULT_CONCURRENT_JOBS_LIMIT,
    );
    const planLimit =
      edition === ApEdition.CLOUD
        ? getConcurrentJobsLimitForCloudPlan(platform.plan.plan)
        : null;
    const fallback = planLimit ?? defaultLimit;
    return {
      shown: workerGroupsLock.reason({ edition, plan: platform.plan }) !== null,
      disabled: rateLimiterEnabled === false,
      max: planLimit,
      placeholder: fallback
        ? t('Default ({value})', { value: fallback })
        : t('Default'),
      description:
        rateLimiterEnabled === false
          ? t(
              'The rate limiting feature is disabled. Enable the PROJECT_RATE_LIMITER_ENABLED environment variable to use this feature.',
            )
          : planLimit !== null
          ? t(
              'Maximum number of flows that can run at the same time for this project, up to the {value} allowed by your plan',
              { value: planLimit },
            )
          : t(
              'Maximum number of flows that can run at the same time for this project',
            ),
    };
  },
};
