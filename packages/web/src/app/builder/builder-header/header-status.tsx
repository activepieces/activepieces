import { FlowVersionState, isNil } from '@activepieces/shared';
import { t } from 'i18next';
import { Pause } from 'lucide-react';
import { ReactNode } from 'react';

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

export const HeaderStatus = ({ isNarrow }: { isNarrow: boolean }) => {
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
    const marker = <Pause className={cn('size-3.5 shrink-0', colors.solid)} />;
    if (isNarrow) {
      return (
        <StatusMarker
          label={t('Waiting for approval')}
          detail={formatUtils.formatDateWithTime(submittedAt, false)}
        >
          {marker}
        </StatusMarker>
      );
    }
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex min-w-0 items-center gap-2 text-sm text-gray-12">
            {marker}
            <span className="whitespace-nowrap">
              {t('Waiting for approval')}
            </span>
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

  const full = statusText(status, versionNumber);
  if (status === FlowVersionStatus.OLD_VERSION) {
    return (
      <span
        className="shrink-0 whitespace-nowrap text-sm text-gray-12"
        data-testid="builder-version-status"
      >
        {isNarrow
          ? t('Version {number}', { number: versionNumber })
          : full}
      </span>
    );
  }
  const dot = <span className={cn('size-2 shrink-0 rounded-full', colors.dot)} />;
  if (isNarrow) {
    return <StatusMarker label={full}>{dot}</StatusMarker>;
  }
  return (
    <span
      className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-sm text-gray-12"
      data-testid="builder-version-status"
    >
      {dot}
      {full}
    </span>
  );
};

/** Narrow header: the status is a coloured marker; its name is the label and tooltip. */
const StatusMarker = ({
  label,
  detail,
  children,
}: {
  label: string;
  detail?: string;
  children: ReactNode;
}) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <span
        role="img"
        tabIndex={0}
        aria-label={label}
        data-testid="builder-version-status"
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
      >
        {children}
      </span>
    </TooltipTrigger>
    <TooltipContent side="bottom">
      {detail ? `${label} · ${detail}` : label}
    </TooltipContent>
  </Tooltip>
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
