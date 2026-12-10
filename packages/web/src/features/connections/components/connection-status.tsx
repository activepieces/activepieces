import { AppConnectionStatus } from '@activepieces/shared';

import { StatusBadge } from '@/components/custom/status-badge';

import { appConnectionUtils } from '../utils/utils';

export function ConnectionStatus({ status }: { status: AppConnectionStatus }) {
  return (
    <StatusBadge
      status={status}
      icon={appConnectionUtils.getStatusIcon(status)}
      text={appConnectionUtils.getStatusLabel(status)}
    />
  );
}
