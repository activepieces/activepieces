import { FlowRunStatus } from '@activepieces/shared';
import { t } from 'i18next';

import { flowRunUtils } from '@/features/flow-runs';
import { statusColors } from '@/lib/status-colors';
import { cn } from '@/lib/utils';

const RunStatusLabel = ({
  status,
  className,
  labelClassName,
}: {
  status: FlowRunStatus;
  className?: string;
  labelClassName?: string;
}) => {
  const Icon = flowRunUtils.getStatusIcon(status);
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 text-sm font-medium',
        statusColors.of(status).text,
        className,
      )}
    >
      <Icon className="size-4" />
      <span className={labelClassName}>{runStatusWord(status)}</span>
    </span>
  );
};

function runStatusWord(status: FlowRunStatus): string {
  switch (status) {
    case FlowRunStatus.SUCCEEDED:
      return t('Succeeded');
    case FlowRunStatus.RUNNING:
      return t('Running');
    case FlowRunStatus.QUEUED:
      return t('Queued');
    case FlowRunStatus.PAUSED:
      return t('Paused');
    case FlowRunStatus.CANCELED:
      return t('Stopped');
    case FlowRunStatus.TIMEOUT:
      return t('Timed out');
    case FlowRunStatus.FAILED:
    case FlowRunStatus.MEMORY_LIMIT_EXCEEDED:
    case FlowRunStatus.LOG_SIZE_EXCEEDED:
    case FlowRunStatus.QUOTA_EXCEEDED:
    case FlowRunStatus.INTERNAL_ERROR:
      return t('Failed');
  }
}

RunStatusLabel.displayName = 'RunStatusLabel';
export { RunStatusLabel };
