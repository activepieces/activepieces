import { ErrorCode } from '@activepieces/core-utils';
import { ApFlagId, FlowRunWithRetryError } from '@activepieces/shared';
import { t } from 'i18next';
import { ExternalLink } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { FlowRunStatusIcon } from '@/features/flow-runs/components/flow-run-status-icon';
import { flagsHooks } from '@/hooks/flags-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { flowRunUtils } from '@/features/flow-runs/utils/flow-run-utils';
import { useNewWindow } from '@/lib/navigation-utils';

type FailedRetryRunsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  failedRuns: Required<FlowRunWithRetryError>[];
};

export const FailedRetryRunsDialog = ({
  open,
  onOpenChange,
  failedRuns,
}: FailedRetryRunsDialogProps) => {
  const openNewWindow = useNewWindow();
  const { data: retentionDays } = flagsHooks.useFlag<number>(
    ApFlagId.EXECUTION_DATA_RETENTION_DAYS,
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("Runs that couldn't be retried")}</DialogTitle>
        </DialogHeader>
        <ScrollArea className="max-h-[400px]">
          <ul className="flex flex-col gap-3 pr-3">
            {failedRuns.map((run) => {
              return (
                <li
                  key={run.id}
                  className="flex items-start justify-between gap-3 rounded-md border p-3"
                >
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-medium">
                      <FlowRunStatusIcon
                        status={run.status}
                        className="size-4 shrink-0"
                      />
                      <span className="truncate">
                        {t('Previous status')}:{' '}
                        {flowRunUtils.getStatusLabel(run.status)}
                      </span>
                    </div>
                    <p className="text-xs text-gray-11">
                      {retryErrorMessage({ run, retentionDays })}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="shrink-0"
                    onClick={() =>
                      openNewWindow(
                        authenticationSession.appendProjectRoutePrefix(
                          `/runs/${run.id}`,
                        ),
                      )
                    }
                  >
                    <ExternalLink className="size-4" />
                    <span className="sr-only">{t('Open run')}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};

function retryErrorMessage({
  run,
  retentionDays,
}: RetryErrorMessageParams): string {
  switch (run.error.errorCode) {
    case ErrorCode.FLOW_RUN_RETRY_OUTSIDE_RETENTION:
      return t(
        'Retry is only available for {failedJobRetentionDays} after a run fails.',
        {
          failedJobRetentionDays: retentionDays,
        },
      );
    case ErrorCode.FLOW_RUN_NOT_RETRYABLE:
      return t('Only failed runs can be retried from failed step');
    default:
      return run.error.errorMessage ?? t('Internal server error');
  }
}

type RetryErrorMessageParams = {
  run: Required<FlowRunWithRetryError>;
  retentionDays: number | null | undefined;
};
