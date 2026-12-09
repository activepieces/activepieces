import { ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import { useId } from 'react';
import { Link } from 'react-router-dom';

import {
  AdminPage,
  AdminPageHeader,
  AdminSection,
  SettingsPanel,
  SettingsRow,
} from '@/app/components/admin';
import { flagsHooks } from '@/hooks/flags-hooks';

import { AccountDetailsCard } from './account-details-card';
import { LanguageSelect } from './language-select';
import { ProfileSummary } from './profile-summary';
import { ThemePicker } from './theme-picker';

export function AccountSettingsPage() {
  const themeTitleId = useId();
  const { data: showCommunity } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_COMMUNITY,
  );

  return (
    <AdminPage width="content" fill className="gap-7">
      <AdminPageHeader
        title={t('Account Settings')}
        description={t(
          'Your profile and preferences. They follow you across every platform you belong to.',
        )}
      />
      <ProfileSummary />
      <AdminSection
        title={t('Account')}
        description={t('Your name and the email you sign in with.')}
        className="gap-3"
      >
        <AccountDetailsCard />
      </AdminSection>
      <AdminSection
        title={t('Appearance')}
        description={t('Only changes how the app looks for you.')}
        className="gap-3"
      >
        <SettingsPanel flush>
          <SettingsRow
            className="@container"
            title={<span id={themeTitleId}>{t('Theme')}</span>}
            description={t('Light, dark, or match your system.')}
          >
            <ThemePicker labelledBy={themeTitleId} />
          </SettingsRow>
          <SettingsRow
            title={t('Language')}
            description={
              showCommunity ? (
                <Link
                  className="text-accent-11 hover:underline"
                  rel="noopener noreferrer"
                  target="_blank"
                  to="https://www.activepieces.com/docs/about/i18n"
                >
                  {t('Help translate Activepieces →')}
                </Link>
              ) : undefined
            }
          >
            <LanguageSelect />
          </SettingsRow>
        </SettingsPanel>
      </AdminSection>
    </AdminPage>
  );
}
