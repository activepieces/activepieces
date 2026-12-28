import {
  AppConnectionScope,
  AppConnectionStatus,
  AppConnectionWithoutSensitiveData,
} from '@activepieces/shared';
import { t } from 'i18next';

function isGlobal(
  connection: Pick<AppConnectionWithoutSensitiveData, 'scope'>,
) {
  return connection.scope === AppConnectionScope.PLATFORM;
}

function status(value: AppConnectionStatus) {
  switch (value) {
    case AppConnectionStatus.ACTIVE:
      return t('Active');
    case AppConnectionStatus.ERROR:
      return t('Needs reconnecting');
    case AppConnectionStatus.MISSING:
      return t('Missing');
  }
}

function ownerName(
  connection: Pick<AppConnectionWithoutSensitiveData, 'owner' | 'scope'>,
) {
  if (isGlobal(connection)) {
    return t('Platform');
  }
  const owner = connection.owner;
  if (!owner) {
    return null;
  }
  const fullName = [owner.firstName, owner.lastName].filter(Boolean).join(' ');
  return fullName || owner.email;
}

function usage({
  flowCount,
  agentCount,
}: {
  flowCount: number;
  agentCount: number;
}) {
  if (agentCount === 0) {
    return t('{count, plural, =0 {No flows} =1 {1 flow} other {# flows}}', {
      count: flowCount,
    });
  }
  return t(
    '{flows, plural, =1 {1 flow} other {# flows}} and {agents, plural, =1 {1 agent} other {# agents}}',
    { flows: flowCount, agents: agentCount },
  );
}

export const connectionLabels = { isGlobal, status, ownerName, usage };
