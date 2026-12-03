import { isNil } from '@activepieces/core-utils';
import {
  FlowAction,
  FlowActionType,
  FlowRun,
  FlowTrigger,
  isFlowRunStateTerminal,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { ChevronRight, Workflow } from 'lucide-react';
import { Link } from 'react-router-dom';

import { StatusBadge } from '@/components/custom/status-badge';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { flowRunKeys, flowRunsApi, flowRunUtils } from '@/features/flow-runs';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';

import { subflowRunUtils } from './subflow-run-utils';

const SubflowRunCard = ({
  step,
  output,
  errorMessage,
}: SubflowRunCardProps) => {
  const runId = isCallFlowStep(step)
    ? subflowRunUtils.readRunId({ output, errorMessage })
    : null;
  const {
    data: subflowRun,
    isLoading,
    errorUpdateCount,
  } = useQuery({
    queryKey: flowRunKeys.detail(runId ?? ''),
    queryFn: () => flowRunsApi.getPopulated(runId!),
    enabled: !isNil(runId),
    retry: false,
    refetchInterval: (query) =>
      subflowRunUtils.shouldCheckAgain({
        run: query.state.data,
        failedChecks: query.state.errorUpdateCount,
      })
        ? POLL_INTERVAL_MS
        : false,
  });

  if (isNil(runId)) {
    return <></>;
  }
  if (isNil(subflowRun)) {
    return (
      <div className="px-3 pt-3">
        <div
          className="flex items-center gap-2.5 rounded-lg border border-gray-6 px-3 py-2.5"
          data-testid="subflow-run-card"
        >
          <CardIcon />
          <CardText
            title={t('Subflow run')}
            detail={missingRunDetail({
              isLoading,
              failedChecks: errorUpdateCount,
            })}
          />
        </div>
      </div>
    );
  }
  return (
    <div className="px-3 pt-3">
      <Link
        className="flex items-center gap-2.5 rounded-lg border border-gray-6 px-3 py-2.5 transition-colors hover:bg-gray-2"
        to={authenticationSession.appendProjectRoutePrefix(`/runs/${runId}`)}
        data-testid="subflow-run-card"
      >
        <CardIcon />
        <CardText
          title={
            subflowRun.flowVersion?.displayName ?? `#${subflowRun.id.slice(-6)}`
          }
          detail={runDetail(subflowRun)}
        />
        <StatusBadge
          status={subflowRun.status}
          icon={flowRunUtils.getStatusIcon(subflowRun.status)}
          text={
            flowRunUtils.getStatusLabelOverride(subflowRun.status) ??
            formatUtils.convertEnumToHumanReadable(subflowRun.status)
          }
        />
        <ChevronRight className="size-4 shrink-0 text-gray-11" />
      </Link>
    </div>
  );
};

SubflowRunCard.displayName = 'SubflowRunCard';

const CardIcon = () => (
  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gray-3 text-gray-11">
    <Workflow className="size-4" />
  </span>
);

const CardText = ({ title, detail }: { title: string; detail: string }) => (
  <span className="flex min-w-0 flex-1 flex-col">
    <TextWithTooltip tooltipMessage={title}>
      <span className="text-sm font-medium text-gray-12">{title}</span>
    </TextWithTooltip>
    <span className="truncate text-xs text-gray-11">{detail}</span>
  </span>
);

function missingRunDetail({
  isLoading,
  failedChecks,
}: MissingRunDetailParams): string {
  if (isLoading) {
    return t('Loading...');
  }
  return subflowRunUtils.shouldCheckAgain({ run: undefined, failedChecks })
    ? t('Not started yet')
    : t('Run not found');
}

function runDetail(run: FlowRun): string {
  if (
    isNil(run.startTime) ||
    isNil(run.finishTime) ||
    !isFlowRunStateTerminal({ status: run.status, ignoreInternalError: false })
  ) {
    return t('Subflow run');
  }
  const durationMs =
    new Date(run.finishTime).getTime() - new Date(run.startTime).getTime();
  return `${t('Subflow run')} · ${formatUtils.formatDuration(
    durationMs,
    true,
  )}`;
}

function isCallFlowStep(step: FlowAction | FlowTrigger): boolean {
  return (
    step.type === FlowActionType.PIECE &&
    step.settings.pieceName === SUBFLOWS_PIECE_NAME &&
    step.settings.actionName === CALL_FLOW_ACTION_NAME
  );
}

const POLL_INTERVAL_MS = 5000;
const SUBFLOWS_PIECE_NAME = '@activepieces/piece-subflows';
const CALL_FLOW_ACTION_NAME = 'callFlow';

type MissingRunDetailParams = {
  isLoading: boolean;
  failedChecks: number;
};

type SubflowRunCardProps = {
  step: FlowAction | FlowTrigger;
  output: unknown;
  errorMessage: string | undefined;
};

export { SubflowRunCard };
