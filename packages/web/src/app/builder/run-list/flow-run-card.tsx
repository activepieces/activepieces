import { FlowRun, isFlowRunStateTerminal } from '@activepieces/shared';
import { t } from 'i18next';
import { Repeat } from 'lucide-react';
import React from 'react';
import { useNavigate } from 'react-router-dom';

import { CardListItem } from '@/components/custom/card-list';
import { FormattedDate } from '@/components/custom/formatted-date';
import { Button } from '@/components/ui/button';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { RunRetryMenu } from '../run-view/run-retry-menu';
import { RunStatusLabel } from '../run-view/run-status-label';

const FlowRunCard = React.memo(
  ({ run, viewedRunId, refetchRuns }: FlowRunCardProps) => {
    const navigate = useNavigate();
    const isViewed = run.id === viewedRunId;
    const isTerminal = isFlowRunStateTerminal({
      status: run.status,
      ignoreInternalError: false,
    });
    return (
      <CardListItem
        className={cn('px-4 gap-3', {
          'bg-gray-5': isViewed,
        })}
        style={{ height: `${FLOW_CARD_HEIGHT}px` }}
        aria-current={isViewed ? 'true' : undefined}
        onClick={() => {
          navigate(`/runs/${run.id}`);
        }}
        key={run.id}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <FormattedDate
            date={new Date(run.created ?? new Date())}
            includeTime={true}
            className="text-sm text-gray-12 tabular-nums select-none cursor-default"
          />
          <div className="flex items-center gap-2 text-xs text-gray-11">
            <RunStatusLabel status={run.status} className="text-xs" />
            {isTerminal && run.startTime && run.finishTime && (
              <span className="tabular-nums">
                {formatUtils.formatDuration(
                  new Date(run.finishTime).getTime() -
                    new Date(run.startTime).getTime(),
                  false,
                )}
              </span>
            )}
          </div>
        </div>
        <div className="ml-auto">
          <RunRetryMenu
            run={run}
            viewedRunId={viewedRunId}
            onRetried={refetchRuns}
          >
            {({ isRetrying }) => (
              <Button
                variant="ghost"
                size="icon-sm"
                loading={isRetrying}
                data-testid="flow-run-card-retry"
                aria-label={t('Retry run')}
                onClick={(e) => e.stopPropagation()}
              >
                <Repeat className="size-4" />
              </Button>
            )}
          </RunRetryMenu>
        </div>
      </CardListItem>
    );
  },
);

FlowRunCard.displayName = 'FlowRunCard';
export { FlowRunCard };

export const FLOW_CARD_HEIGHT = 64;

type FlowRunCardProps = {
  run: FlowRun;
  viewedRunId?: string;
  refetchRuns: () => void;
};
