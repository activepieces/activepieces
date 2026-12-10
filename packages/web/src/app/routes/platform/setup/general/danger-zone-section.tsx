import {
  hasActiveSubscription,
  PLATFORM_PURGE_DELAY_DAYS,
} from '@activepieces/shared';
import dayjs from 'dayjs';
import { t } from 'i18next';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { adminLayout, DangerZone, SettingsRow } from '@/app/components/admin';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

export const DangerZoneSection = ({ platformName }: DangerZoneSectionProps) => {
  const { platform } = platformHooks.useCurrentPlatform();
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const hasSubscription = hasActiveSubscription(platform.plan.plan);
  const { mutateAsync: deletePlatform } = platformHooks.useDeletePlatform();
  const confirmationTarget =
    platformName.trim().length > 0 ? platformName.trim() : 'delete platform';
  const purgeDate = dayjs()
    .add(PLATFORM_PURGE_DELAY_DAYS, 'day')
    .format('MMMM D, YYYY');

  return (
    <DangerZone>
      <SettingsRow
        title={t('Delete organization')}
        description={
          <>
            {t('Once deleted, your organization can’t be recovered.')}
            {hasSubscription
              ? ` ${t(
                  'Cancel your subscription before deleting this platform.',
                )}`
              : ''}
          </>
        }
      >
        <Button
          {...adminControl(AdminControl.GENERAL_PLATFORM_DELETE_OPEN)}
          type="button"
          variant="destructive"
          size="sm"
          disabled={hasSubscription}
          onClick={() => setIsDeleteOpen(true)}
        >
          <Trash2 />
          {t('Delete organization')}
        </Button>
      </SettingsRow>
      <ConfirmationDeleteDialog
        errorTitle={t("Couldn't delete platform")}
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        contentClassName={adminLayout.dialog.sm}
        title={t('Delete organization')}
        message={
          <span className="flex flex-col gap-3">
            <span className="text-gray-12 font-medium">
              {t(
                '{name} will be deleted for everyone. This cannot be undone.',
                { name: confirmationTarget },
              )}
            </span>
            <span>
              {t(
                'Access ends the moment you confirm: everyone is signed out, every flow stops running, and all API keys stop working.',
              )}
            </span>
            <span>
              {t(
                'Your projects, flows, connections, agents and tables are erased on {date}.',
                { date: purgeDate },
              )}
            </span>
          </span>
        }
        confirmText={confirmationTarget}
        buttonText={t('Delete organization')}
        pendingText={t('Deleting…')}
        controlId={AdminControl.GENERAL_PLATFORM_DELETE_CONFIRM}
        mutationFn={() => deletePlatform()}
      />
    </DangerZone>
  );
};

type DangerZoneSectionProps = {
  platformName: string;
};
