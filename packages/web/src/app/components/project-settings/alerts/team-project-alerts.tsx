import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { Mail, Trash2 } from 'lucide-react';

import { SettingsRow } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { LoadingSpinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { alertMutations, alertQueries } from '@/features/alerts';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';

import { AddAlertEmailForm } from './add-alert-email-form';

export const TeamProjectAlerts = () => {
  const { checkAccess } = useAuthorization();
  const { project } = projectCollectionUtils.useCurrentProject();
  const {
    data: alertsData,
    isLoading: alertsLoading,
    isError: alertsError,
    refetch,
  } = alertQueries.useAlertsEmailList();
  const { mutate: deleteAlert } = alertMutations.useDeleteAlert();

  const canWriteAlerts = checkAccess(Permission.WRITE_ALERT);
  const canNotifyOwners =
    canWriteAlerts && checkAccess(Permission.WRITE_PROJECT);

  return (
    <div className="flex flex-col gap-3 pb-6">
      <p className="text-sm text-gray-11">
        {t(
          'When a flow fails, we email the people below. Only the first failure per flow each day sends an email. The rest go in a daily summary.',
        )}
      </p>
      <SettingsRow
        title={
          <label htmlFor="notify-flow-owners">{t('Notify flow owners')}</label>
        }
        description={t('Also email the owner of the flow that failed.')}
        className="border-b border-gray-5 px-0 py-4.5"
      >
        {canNotifyOwners ? (
          <Switch
            id="notify-flow-owners"
            checked={project.notifyFlowOwnerOnFailure}
            onCheckedChange={(checked) =>
              projectCollectionUtils.update(project.id, {
                notifyFlowOwnerOnFailure: checked,
              })
            }
          />
        ) : (
          <span className="text-sm">
            {project.notifyFlowOwnerOnFailure ? t('On') : t('Off')}
          </span>
        )}
      </SettingsRow>
      {canWriteAlerts && (
        <div className="pt-1">
          <AddAlertEmailForm />
        </div>
      )}
      <div className="flex flex-col rounded-lg border border-gray-6">
        {alertsLoading && (
          <div className="flex items-center justify-center py-8">
            <LoadingSpinner className="size-5" />
          </div>
        )}
        {alertsError && !alertsData && (
          <DataFetchErrorState
            entity={t('alert emails')}
            onRetry={refetch}
            variant="section"
          />
        )}
        {alertsData && alertsData.length === 0 && (
          <div className="flex flex-col items-center gap-1 py-8 text-center">
            <p className="text-sm font-medium">{t('No emails added yet')}</p>
            {canWriteAlerts && (
              <p className="text-[13px] text-gray-11">
                {t('Add an email above to get failure alerts.')}
              </p>
            )}
          </div>
        )}
        {alertsData?.map((alert) => (
          <div
            key={alert.id}
            className="flex h-11 items-center gap-2.5 border-b border-gray-5 px-3.5 last:border-b-0"
          >
            <Mail className="size-4 shrink-0 text-gray-10" />
            <span
              className="min-w-0 flex-1 truncate text-sm"
              title={alert.receiver}
              data-testid="alert-email-receiver"
            >
              {alert.receiver}
            </span>
            {canWriteAlerts && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('Remove')}
                onClick={() => deleteAlert(alert)}
              >
                <Trash2 className="size-4 text-gray-11" />
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
