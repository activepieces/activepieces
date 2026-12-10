import { FlowVersionState, isNil } from '@activepieces/shared';
import { t } from 'i18next';
import { Pause } from 'lucide-react';

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { flowHooks } from '@/features/flows';
import { formatUtils } from '@/lib/format-utils';
import { statusColors } from '@/lib/status-colors';
import { FlowVersionStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { useBuilderStateContext } from '../builder-hooks';

import { usePendingApproval } from './approval-actions';

export const useFlowVersionStatus = (): FlowVersionStatus => {
  const [flowVersion, publishedVersionId] = useBuilderStateContext((state) => [
    state.flowVersion,
    state.flow.publishedVersionId,
  ]);
  const pendingApproval = usePendingApproval();
  if (!isNil(pendingApproval)) {
    return FlowVersionStatus.WAITING_FOR_APPROVAL;
  }
  if (flowVersion.state === FlowVersionState.DRAFT) {
    return isNil(publishedVersionId)
      ? FlowVersionStatus.DRAFT
      : FlowVersionStatus.UNPUBLISHED_CHANGES;
  }
  if (flowVersion.id === publishedVersionId) {
    return FlowVersionStatus.PUBLISHED;
  }
  return FlowVersionStatus.OLD_VERSION;
};

export const HeaderStatus = () => {
  const status = useFlowVersionStatus();
  const [flowVersion] = useBuilderStateContext((state) => [state.flowVersion]);
  const pendingApproval = usePendingApproval();
  const versionNumber = flowHooks.useGetFlowVersionNumber({
    flowId: flowVersion.flowId,
    versionId: flowVersion.id,
  });
  const colors = statusColors.of(status);

  if (status === FlowVersionStatus.WAITING_FOR_APPROVAL && pendingApproval) {
    const submittedAt = new Date(pendingApproval.submittedAt);
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex min-w-0 items-center gap-2 text-sm text-gray-12">
            <Pause className={cn('size-3.5 shrink-0', colors.solid)} />
            <StatusWords full={t('Waiting for approval')} />
            <span className="truncate text-gray-11 @max-4xl:hidden">
              {'· '}
              {t('submitted {time}', {
                time: formatUtils.formatDate(submittedAt),
              })}
            </span>
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {formatUtils.formatDateWithTime(submittedAt, false)}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <span
      className="inline-flex min-w-0 items-center gap-2 text-sm text-gray-12"
      data-testid="builder-version-status"
    >
      {status !== FlowVersionStatus.OLD_VERSION && (
        <span className={cn('size-2 shrink-0 rounded-full', colors.dot)} />
      )}
      <StatusWords full={statusText(status, versionNumber)} />
    </span>
  );
};

const StatusWords = ({ full }: { full: string }) => (
  <span className="truncate" title={full}>
    {full}
  </span>
);

function statusText(status: FlowVersionStatus, versionNumber: number | string) {
  switch (status) {
    case FlowVersionStatus.DRAFT:
      return t('Not published');
    case FlowVersionStatus.UNPUBLISHED_CHANGES:
      return t('Unpublished changes');
    case FlowVersionStatus.PUBLISHED:
      return t('Published');
    case FlowVersionStatus.WAITING_FOR_APPROVAL:
      return t('Waiting for approval');
    case FlowVersionStatus.OLD_VERSION:
      return t('Viewing version #{number}', { number: versionNumber });
  }
}
