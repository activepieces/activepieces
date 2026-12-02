import { isNil } from '@activepieces/core-utils';
import {
  FlowAction,
  FlowActionType,
  FlowTrigger,
  isFlowRunStateTerminal,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { CornerDownRight } from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  FlowRunStatusIcon,
  flowRunKeys,
  flowRunsApi,
  flowRunUtils,
} from '@/features/flow-runs';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';

const SubflowRunLink = ({ step, output }: SubflowRunLinkProps) => {
  const runId = isCallFlowStep(step) ? readRunId(output) : null;
  const { data: subflowRun } = useQuery({
    queryKey: flowRunKeys.detail(runId ?? ''),
    queryFn: () => flowRunsApi.getPopulated(runId!),
    enabled: !isNil(runId),
    retry: false,
    refetchInterval: (query) =>
      isNil(query.state.data) ||
      !isFlowRunStateTerminal({
        status: query.state.data.status,
        ignoreInternalError: false,
      })
        ? POLL_INTERVAL_MS
        : false,
  });

  if (isNil(runId)) {
    return <></>;
  }
  return (
    <div className="flex min-w-0 items-center gap-2 px-3 py-1.5 text-xs text-gray-11">
      <CornerDownRight className="size-3.5 shrink-0" />
      <Link
        className="shrink-0 text-accent-11 underline"
        to={authenticationSession.appendProjectRoutePrefix(`/runs/${runId}`)}
      >
        {t('Open subflow run')}
      </Link>
      {isNil(subflowRun) ? (
        <span className="truncate">{t('Subflow run not found yet')}</span>
      ) : (
        <span className="flex min-w-0 items-center gap-1">
          <FlowRunStatusIcon
            status={subflowRun.status}
            className="size-3.5 shrink-0"
          />
          <span className="truncate">
            {flowRunUtils.getStatusLabelOverride(subflowRun.status) ??
              formatUtils.convertEnumToHumanReadable(subflowRun.status)}
          </span>
        </span>
      )}
    </div>
  );
};

SubflowRunLink.displayName = 'SubflowRunLink';

function isCallFlowStep(step: FlowAction | FlowTrigger): boolean {
  return (
    step.type === FlowActionType.PIECE &&
    step.settings.pieceName === SUBFLOWS_PIECE_NAME &&
    step.settings.actionName === CALL_FLOW_ACTION_NAME
  );
}

function readRunId(output: unknown): string | null {
  if (typeof output !== 'object' || isNil(output) || !('runId' in output)) {
    return null;
  }
  return typeof output.runId === 'string' ? output.runId : null;
}

const POLL_INTERVAL_MS = 5000;
const SUBFLOWS_PIECE_NAME = '@activepieces/piece-subflows';
const CALL_FLOW_ACTION_NAME = 'callFlow';

type SubflowRunLinkProps = {
  step: FlowAction | FlowTrigger;
  output: unknown;
};

export { SubflowRunLink };
