import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { Trash2 } from 'lucide-react';

import {
  RowMenuItem,
  RowMenuTrigger,
} from '@/app/routes/connections/row-menu';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { LoadingSpinner } from '@/components/custom/spinner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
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

  const writeAlertPermission =
    checkAccess(Permission.WRITE_ALERT) &&
    checkAccess(Permission.WRITE_PROJECT);
  const deniedReason = writeAlertPermission
    ? undefined
    : t('Only project admins can do this');

  return (
    <div className="flex flex-col gap-8">
      <p className="text-sm text-gray-11">
        {t(
          'Each flow sends at most one failure email a day. Other failures arrive in a daily summary.',
        )}
      </p>
      <div className="flex items-center justify-between gap-4 border-y border-gray-6 py-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Label htmlFor="notify-flow-owners" className="text-sm font-medium">
            {t('Notify flow owners')}
          </Label>
          <p className="text-xs text-gray-11">
            {t(
              'Also email the flow owner when their flow fails, even if they are not in the list below.',
            )}
          </p>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="shrink-0">
              <Switch
                id="notify-flow-owners"
                checked={project.notifyFlowOwnerOnFailure}
                disabled={!writeAlertPermission}
                onCheckedChange={(checked) =>
                  projectCollectionUtils.update(project.id, {
                    notifyFlowOwnerOnFailure: checked,
                  })
                }
              />
            </span>
          </TooltipTrigger>
          {deniedReason && (
            <TooltipContent side="bottom">{deniedReason}</TooltipContent>
          )}
        </Tooltip>
      </div>
      <section className="flex flex-col gap-3" aria-labelledby="alert-emails">
        <h3 id="alert-emails" className="text-sm font-medium text-gray-12">
          {t('Emails')}
        </h3>
        {alertsLoading && (
          <div className="flex items-center py-4">
            <LoadingSpinner className="size-5" />
          </div>
        )}
        {alertsError && (
          <DataFetchErrorState
            variant="inline"
            entity={t('alert emails')}
            onRetry={refetch}
          />
        )}
        {alertsData && alertsData.length === 0 && (
          <p className="text-sm text-gray-11">{t('No emails yet')}</p>
        )}
        {Array.isArray(alertsData) && alertsData.length > 0 && (
          <ul className="border-t border-gray-6">
            {alertsData.map((alert) => (
              <li
                key={alert.id}
                className="flex min-h-11 items-center justify-between gap-4 border-b border-gray-6 py-1.5"
              >
                <span
                  className="min-w-0 truncate text-sm text-gray-12"
                  data-testid="alert-email-receiver"
                  title={alert.receiver}
                >
                  {alert.receiver}
                </span>
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <RowMenuTrigger
                      aria-label={t('Actions for {name}', {
                        name: alert.receiver,
                      })}
                    />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <RowMenuItem
                      icon={Trash2}
                      destructive
                      disabledReason={deniedReason}
                      onSelect={() => deleteAlert(alert)}
                    >
                      {t('Remove email')}
                    </RowMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}
        <AddAlertEmailForm />
      </section>
    </div>
  );
};
