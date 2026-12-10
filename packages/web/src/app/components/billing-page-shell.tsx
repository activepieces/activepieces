import { isNil } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  PlatformBillingInformation,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ReactNode } from 'react';

import { AdminPage, AdminPageHeader } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { LoadingSpinner } from '@/components/custom/spinner';
import { billingQueries, enterpriseDocs } from '@/features/billing';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';

import { LockedFeatureGuard } from './locked-feature-guard';

export function BillingPageShell({
  lockTitle,
  children,
}: BillingPageShellProps) {
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);

  if (edition === ApEdition.COMMUNITY) {
    return (
      <AdminPage>
        <AdminPageHeader />
        <LockedFeatureGuard
          featureKey="BILLING"
          locked
          lockTitle={lockTitle}
          lockDescription={t(
            'Switch to the Enterprise edition to manage billing and usage.',
          )}
          guide={{
            url: enterpriseDocs.switchToEnterpriseUrl,
            label: t('How to switch to the Enterprise edition'),
          }}
          showContactSales={false}
        >
          {null}
        </LockedFeatureGuard>
      </AdminPage>
    );
  }

  return <BillingPageContent>{children}</BillingPageContent>;
}

function BillingPageContent({ children }: BillingPageContentProps) {
  const { platform } = platformHooks.useCurrentPlatform();
  const {
    data: info,
    isError,
    refetch,
  } = billingQueries.usePlatformSubscription(platform.id);

  if (isNil(info)) {
    return (
      <AdminPage>
        <AdminPageHeader />
        {isError ? (
          <DataFetchErrorState
            entity={t('billing information')}
            onRetry={refetch}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center">
            <LoadingSpinner />
          </div>
        )}
      </AdminPage>
    );
  }

  return <>{children({ platform, info })}</>;
}

type CurrentPlatform = ReturnType<
  typeof platformHooks.useCurrentPlatform
>['platform'];

type BillingPageShellRenderParams = {
  platform: CurrentPlatform;
  info: PlatformBillingInformation;
};

type BillingPageContentProps = {
  children: (params: BillingPageShellRenderParams) => ReactNode;
};

type BillingPageShellProps = BillingPageContentProps & {
  lockTitle: string;
};
