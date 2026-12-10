import { FlowRunStatus } from '@activepieces/shared';

import { flowRunUtils } from '@/features/flow-runs/utils/flow-run-utils';
import { statusColors } from '@/lib/status-colors';
import { cn } from '@/lib/utils';

export function RunStatus({ status, className }: RunStatusProps) {
  const Icon = flowRunUtils.getStatusIcon(status);
  const colors = statusColors.of(status);
  const isRunning = status === FlowRunStatus.RUNNING;
  return (
    <span
      data-slot="run-status"
      className={cn(
        'inline-flex h-5 w-fit shrink-0 items-center gap-1 rounded-full pl-1.5 pr-2 text-xs font-medium whitespace-nowrap',
        isRunning ? 'bg-gray-3' : colors.background,
        colors.text,
        className,
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          'size-3.5 shrink-0',
          isRunning && 'animate-spin motion-reduce:animate-none',
        )}
      />
      {flowRunUtils.getStatusLabel(status)}
    </span>
  );
}

type RunStatusProps = {
  status: FlowRunStatus;
  className?: string;
};
