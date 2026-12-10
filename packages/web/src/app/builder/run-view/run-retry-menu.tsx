import { Permission } from '@activepieces/core-utils';
import {
  FlowRetryStrategy,
  FlowRun,
  isFailedState,
} from '@activepieces/shared';
import { t } from 'i18next';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  flowRunMutations,
  flowRunQueries,
} from '@/features/flow-runs/hooks/flow-run-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';

import { useBuilderStateContext } from '../builder-hooks';

const RunRetryMenu = ({
  run,
  viewedRunId,
  onRetried,
  children,
}: RunRetryMenuProps) => {
  const hasPermissionToRetry = useAuthorization().checkAccess(
    Permission.WRITE_RUN,
  );
  const projectId = authenticationSession.getProjectId();
  const navigate = useNavigate();
  const setRun = useBuilderStateContext((state) => state.setRun);
  const [open, setOpen] = useState(false);
  const [isBatchRetryDialogOpen, setIsBatchRetryDialogOpen] = useState(false);
  const mayProcessInBatches = flowRunQueries.useMayProcessInBatches({
    runs: [{ flowId: run.flowId, flowVersionId: run.flowVersionId }],
    includesUnlistedRuns: false,
    enabled: open && isFailedState(run.status),
  });
  const { mutate: retryRun, isPending } = flowRunMutations.useRetryRun({
    onSuccess: ({ run: retriedRun, populatedFlow }) => {
      onRetried?.();
      if (retriedRun.id === viewedRunId) {
        setRun({ ...retriedRun, steps: {} }, populatedFlow.version);
        return;
      }
      navigate(`/runs/${retriedRun.id}`);
    },
  });
  const retry = (retryStrategy: FlowRetryStrategy) =>
    retryRun({
      runId: run.id,
      flowId: run.flowId,
      projectId: projectId!,
      retryStrategy,
    });

  return (
    <>
      <PermissionNeededTooltip hasPermission={hasPermissionToRetry}>
        <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
          <DropdownMenuTrigger
            asChild
            disabled={!hasPermissionToRetry || isPending}
          >
            {children({ isRetrying: isPending, isOpen: open })}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={(e) => {
                e.stopPropagation();
                retry(FlowRetryStrategy.ON_LATEST_VERSION);
              }}
            >
              {t('On latest version')}
            </DropdownMenuItem>
            {isFailedState(run.status) && (
              <DropdownMenuItem
                onClick={(e) => {
                  e.stopPropagation();
                  if (mayProcessInBatches) {
                    setIsBatchRetryDialogOpen(true);
                    return;
                  }
                  retry(FlowRetryStrategy.FROM_FAILED_STEP);
                }}
              >
                {t('From failed step')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </PermissionNeededTooltip>
      <ConfirmationDeleteDialog
        open={isBatchRetryDialogOpen}
        onOpenChange={setIsBatchRetryDialogOpen}
        title={t('Retry from failed step')}
        message={t('Are you sure you want to retry from the failed step?')}
        warning={t(
          'If a batch step failed, retrying can run its batches again, including the ones that already succeeded. Anything they sent to other apps can be sent twice.',
        )}
        buttonText={t('Retry')}
        confirmVariant="default"
        entityName={t('Run')}
        mutationFn={async () => retry(FlowRetryStrategy.FROM_FAILED_STEP)}
      />
    </>
  );
};

RunRetryMenu.displayName = 'RunRetryMenu';
export { RunRetryMenu };

type RunRetryMenuProps = {
  run: FlowRun;
  viewedRunId?: string;
  onRetried?: () => void;
  children: (state: {
    isRetrying: boolean;
    isOpen: boolean;
  }) => React.ReactNode;
};
