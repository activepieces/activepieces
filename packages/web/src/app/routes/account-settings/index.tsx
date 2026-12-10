import { ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import { useId } from 'react';

import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { flagsHooks } from '@/hooks/flags-hooks';
import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

import { AccountDetailsRows } from './account-details-rows';
import { AccountRow, AccountSection } from './account-row';
import { LanguageSelect } from './language-select';
import { ProfilePhotoRow } from './profile-photo-row';
import { ThemePicker } from './theme-picker';

export function AccountSettingsPage() {
  const themeTitleId = useId();
  const { data: showCommunity } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_COMMUNITY,
  );

  return (
    <div className="flex flex-col pb-12">
      <ProjectPageHeader title={t('Account settings')} />
      <div
        className={cn(
          'flex max-w-[720px] flex-col gap-8 pt-2',
          DASHBOARD_CONTENT_PADDING_X,
        )}
      >
        <AccountSection title={t('Profile')} testId="account-details-card">
          <ProfilePhotoRow />
          <AccountDetailsRows />
        </AccountSection>
        <AccountSection title={t('Appearance')}>
          <AccountRow
            className="@container"
            label={t('Theme')}
            labelId={themeTitleId}
            action={<ThemePicker labelledBy={themeTitleId} />}
          />
          <AccountRow
            label={t('Language')}
            description={
              showCommunity ? (
                <a
                  className="text-accent-11 underline-offset-4 hover:underline"
                  rel="noopener noreferrer"
                  target="_blank"
                  href="https://www.activepieces.com/docs/about/i18n"
                >
                  {t('Help translate the app')}
                </a>
              ) : undefined
            }
            action={<LanguageSelect />}
          />
        </AccountSection>
      </div>
    </div>
  );
}
