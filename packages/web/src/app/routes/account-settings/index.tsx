import { ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import { useId } from 'react';

import { flagsHooks } from '@/hooks/flags-hooks';

import { AccountDetailsRows } from './account-details-rows';
import { AccountRow, AccountRows } from './account-row';
import { LanguageSelect } from './language-select';
import { ProfilePhotoRow } from './profile-photo-row';
import { ThemePicker } from './theme-picker';

export function ProfileSettings() {
  return (
    <AccountRows testId="account-details-card">
      <ProfilePhotoRow />
      <AccountDetailsRows />
    </AccountRows>
  );
}

export function AppearanceSettings() {
  const themeTitleId = useId();
  const { data: showCommunity } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_COMMUNITY,
  );
  return (
    <AccountRows>
      <AccountRow
        settingId="appearance.theme"
        className="@container"
        label={t('Theme')}
        labelId={themeTitleId}
        action={<ThemePicker labelledBy={themeTitleId} />}
      />
      <AccountRow
        settingId="appearance.language"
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
    </AccountRows>
  );
}
