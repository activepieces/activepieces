import { isNil, Permission } from '@activepieces/core-utils';
import { AlertChannel } from '@activepieces/shared';
import { t } from 'i18next';

import { SettingsRow } from '@/app/components/admin';
import { Switch } from '@/components/ui/switch';
import { alertQueries } from '@/features/alerts';
import { alertMutations } from '@/features/alerts/hooks/alert-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { userHooks } from '@/hooks/user-hooks';

export const PersonalProjectAlerts = () => {
  const { checkAccess } = useAuthorization();
  const { data: currentUser } = userHooks.useCurrentUser();
  const { data: alertsData, isLoading: isLoadingAlerts } =
    alertQueries.useAlertsEmailList();

  const userEmail = currentUser?.email;
  const writeAlertPermission =
    checkAccess(Permission.WRITE_ALERT) &&
    checkAccess(Permission.WRITE_PROJECT);

  const userAlert = alertsData?.find(
    (alert) =>
      alert.channel === AlertChannel.EMAIL &&
      alert.receiver.toLowerCase() === userEmail?.toLowerCase(),
  );
  const isUserSubscribedToAlerts = !isNil(userAlert);

  const { mutate: subscribeToAlerts, isPending: isSubscribingToAlerts } =
    alertMutations.useCreateAlert();

  const { mutate: unsubscribeToAlerts, isPending: isUnsubscribingToAlerts } =
    alertMutations.useDeleteAlert();

  const isToggling = isSubscribingToAlerts || isUnsubscribingToAlerts;

  if (!userEmail) {
    return null;
  }

  const handleToggle = (next: boolean) => {
    if (next) {
      subscribeToAlerts({ email: userEmail });
      return;
    }
    if (userAlert) {
      unsubscribeToAlerts(userAlert);
    }
  };

  return (
    <SettingsRow
      title={
        <label htmlFor="personal-alerts-switch">
          {t('Email me when my flows fail')}
        </label>
      }
      description={t(
        'Only the first failure per flow each day. The rest go in a daily summary.',
      )}
      className="px-0 py-4.5"
    >
      <Switch
        id="personal-alerts-switch"
        checked={isUserSubscribedToAlerts}
        disabled={
          isLoadingAlerts || isToggling || writeAlertPermission === false
        }
        onCheckedChange={handleToggle}
      />
    </SettingsRow>
  );
};
