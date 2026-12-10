import { ApEdition, ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';

import { AdminPageHeader, AdminSection } from '@/app/components/admin';
import { TelemetrySettings } from '@/app/routes/platform/infra/configurations';
import { DefaultProjectsSection } from '@/app/routes/platform/security/project-role/default-projects-section';
import { PersonalProjectsSection } from '@/app/routes/platform/security/project-role/personal-projects-section';
import { AppearanceSection } from '@/app/routes/platform/setup/general/appearance-section';
import { LockedFeatureRow } from '@/features/billing';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';

import { DangerZoneSection } from './danger-zone-section';

export const GeneralPage = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const { data: user } = userHooks.useCurrentUser();

  const isCloud = edition === ApEdition.CLOUD;
  const canDeletePlatform = isCloud && platform.ownerId === user?.id;

  return (
    <AppearanceSection header={<AdminPageHeader />}>
      <AdminSection
        title={t('New members')}
        description={t('Where people land when they join.')}
      >
        <LockedFeatureRow
          unlocked={platform.plan.projectRolesEnabled}
          featureKey="CUSTOM_ROLES"
          line={t('Changing where new members land is locked.')}
        />
        <PersonalProjectsSection />
        <DefaultProjectsSection />
      </AdminSection>
      {!isCloud && <TelemetrySettings />}
      {canDeletePlatform && <DangerZoneSection platformName={platform.name} />}
    </AppearanceSection>
  );
};
