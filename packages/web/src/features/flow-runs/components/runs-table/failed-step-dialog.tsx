import { isNil } from '@activepieces/core-utils';
import {
  FlowAction,
  FlowRun,
  FlowRunStatus,
  FlowTrigger,
  flowStructureUtil,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Link } from 'react-router-dom';

import { JsonViewer } from '@/components/custom/json-viewer';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { flowRunsApi } from '@/features/flow-runs/api/flow-runs-api';
import { FixWithAssistantButton } from '@/features/flow-runs/components/fix-with-assistant';
import { RunStatus } from '@/features/flow-runs/components/run-status';
import { flowRunUtils } from '@/features/flow-runs/utils/flow-run-utils';
import { flowHooks } from '@/features/flows/hooks/flow-hooks';
import { stepsHooks } from '@/features/pieces';
import { PieceIcon } from '@/features/pieces/components/piece-icon';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';

export const FailedStepDialog = ({
  run,
  open,
  onOpenChange,
}: FailedStepDialogProps) => {
  const failedStep = run?.failedStep;
  const isInternalError =
    run?.status === FlowRunStatus.INTERNAL_ERROR && isNil(failedStep);

  const { data: populatedFlow } = flowHooks.useGetFlow({
    flowId: run?.flowId ?? '',
    versionId: run?.flowVersionId,
    enabled: open && !isNil(run) && !isNil(failedStep),
  });

  const { data: populatedRun, isLoading: isLoadingInternalError } = useQuery({
    queryKey: ['flow-run-internal-error', run?.id],
    queryFn: () => flowRunsApi.getPopulated(run!.id),
    enabled: open && !isNil(run) && isInternalError,
  });

  const flowVersion = populatedFlow?.version;
  const stepNode =
    flowVersion && failedStep
      ? flowStructureUtil.getStep(failedStep.name, flowVersion.trigger)
      : undefined;
  const stepNumber =
    flowVersion && failedStep
      ? flowStructureUtil.getStepNumber(flowVersion.trigger, failedStep.name)
      : null;
  const failureTimestamp = run?.finishTime ?? run?.startTime ?? run?.created;
  const internalError = populatedRun?.internalError;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-[min(36rem,calc(100%-2rem))] grid-cols-[minmax(0,1fr)]"
        onClick={(e) => e.stopPropagation()}
      >
        {run && (
          <>
            <DialogHeader className="min-w-0 pr-8">
              <DialogTitle className="truncate text-base">
                {run.flowVersion?.displayName || t('Run failed')}
              </DialogTitle>
              <DialogDescription className="flex items-center gap-2 text-xs">
                <RunStatus status={run.status} />
                {failureTimestamp &&
                  formatUtils.formatDateWithTime(
                    new Date(failureTimestamp),
                    true,
                  )}
              </DialogDescription>
            </DialogHeader>
            {isInternalError ? (
              isLoadingInternalError ? (
                <Skeleton className="h-40 w-full rounded-md" />
              ) : internalError ? (
                <JsonViewer
                  json={internalError.message}
                  title={t('Internal error ({source})', {
                    source: internalError.source,
                  })}
                  className="max-h-[400px] min-w-0 overflow-auto"
                  hideDownload
                />
              ) : (
                <p className="text-sm text-gray-11">
                  {t('No error details available')}
                </p>
              )
            ) : failedStep?.message ? (
              <JsonViewer
                json={failedStep.message}
                title={
                  <span className="flex min-w-0 items-center gap-2">
                    {stepNode ? (
                      <StepIconBadge step={stepNode} />
                    ) : (
                      <Skeleton className="size-6 shrink-0 rounded-md" />
                    )}
                    <span className="truncate">
                      {stepNumber
                        ? `${stepNumber}. ${failedStep.displayName}`
                        : failedStep.displayName}
                    </span>
                  </span>
                }
                className="max-h-[400px] min-w-0 overflow-auto"
                hideDownload
              />
            ) : (
              <p className="text-sm text-gray-11">
                {flowRunUtils.getRunReason(run) ??
                  t('No error message available')}
              </p>
            )}
            <DialogFooter>
              <FixWithAssistantButton
                run={run}
                onClick={() => onOpenChange(false)}
              />
              <Button asChild>
                <Link
                  to={authenticationSession.appendProjectRoutePrefix(
                    `/runs/${run.id}`,
                  )}
                >
                  {t('Open run')}
                </Link>
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

const StepIconBadge = ({ step }: { step: FlowAction | FlowTrigger }) => {
  const { stepMetadata, isLoading } = stepsHooks.useStepMetadata({ step });
  if (isLoading || !stepMetadata) {
    return <Skeleton className="size-6 shrink-0 rounded-md" />;
  }
  return (
    <PieceIcon
      logoUrl={stepMetadata.logoUrl}
      displayName={stepMetadata.displayName}
      size="xs"
      border={false}
      showTooltip={false}
    />
  );
};

type FailedStepDialogProps = {
  run: FlowRun | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};
