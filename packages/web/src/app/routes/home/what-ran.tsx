import {
  FlowRun,
  FlowRunStatus,
  isNil,
  PopulatedFlow,
  RunEnvironment,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { t } from 'i18next';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import {
  FAILED_RUN_STATUSES,
  flowRunUtils,
  flowRunsApi,
} from '@/features/flow-runs';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';
import { statusColors } from '@/lib/status-colors';
import { cn } from '@/lib/utils';

import { HomeSection, SectionLink } from './home-section';
import { nextRunUtils } from './next-run';

export function useRunsToday({
  projectId,
  enabled,
}: {
  projectId: string;
  enabled: boolean;
}) {
  const [since] = useState(() => dayjs().startOf('day').toISOString());
  const query = useQuery({
    queryKey: ['home-runs-today', projectId, since],
    queryFn: () => listRunsSince({ projectId, since }),
    enabled,
    staleTime: 60_000,
  });
  const runs = query.data ?? EMPTY_RUNS;
  const failed = runs.filter((run) => FAILED_RUN_STATUSES.includes(run.status));
  return {
    since,
    runs,
    total: runs.length,
    failed: failed.length,
    isSuccess: query.isSuccess,
    isLoading: query.isLoading,
    isLoadingError: query.isLoadingError,
    refetch: query.refetch,
  };
}

export function WhatRan({
  projectId,
  flows,
  flowsLoading,
}: {
  projectId: string;
  flows: PopulatedFlow[];
  flowsLoading: boolean;
}) {
  const today = useRunsToday({ projectId, enabled: true });
  const [now] = useState(() => new Date());
  const rows = buildRows({ runs: today.runs, flows, now });
  const shown = rows.slice(0, MAX_ROWS);
  const showNext = shown.some((row) => !isNil(row.nextRun));
  const isLoading = today.isLoading || flowsLoading;

  if (!isLoading && !today.isLoadingError && rows.length === 0) {
    return null;
  }

  return (
    <HomeSection
      title={t('What ran today')}
      action={
        today.total > 0 && (
          <SectionLink
            to={authenticationSession.appendProjectRoutePrefix(
              `/runs?${new URLSearchParams([['createdAfter', today.since]])}`,
            )}
          >
            {t('View runs')}
          </SectionLink>
        )
      }
    >
      {today.isLoadingError ? (
        <div className="flex min-h-14 items-center border-b border-gray-6 px-4 py-2">
          <DataFetchErrorState
            variant="inline"
            entity={t('runs')}
            onRetry={today.refetch}
          />
        </div>
      ) : (
        <ul>
          {isLoading
            ? Array.from({ length: MAX_ROWS }).map((_, index) => (
                <li
                  key={index}
                  className="flex min-h-11 items-center border-b border-gray-6 px-4 py-1.5"
                >
                  <Skeleton className="h-4 w-1/3" />
                </li>
              ))
            : shown.map((row) => (
                <li
                  key={row.flowId}
                  data-testid="home-what-ran-row"
                  className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-0.5 border-b border-gray-6 px-4 py-1.5 text-sm"
                >
                  <Link
                    to={authenticationSession.appendProjectRoutePrefix(
                      `/flows/${row.flowId}`,
                    )}
                    className="min-w-0 flex-1 basis-40 rounded-sm text-gray-12 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
                  >
                    <TextWithTooltip tooltipMessage={row.name}>
                      <span className="block truncate">{row.name}</span>
                    </TextWithTooltip>
                  </Link>
                  <span className="flex shrink-0 items-center gap-4 tabular-nums">
                    <RunCount
                      status={FlowRunStatus.SUCCEEDED}
                      count={row.succeeded}
                      label={t('{count} succeeded', { count: row.succeeded })}
                    />
                    <RunCount
                      status={FlowRunStatus.FAILED}
                      count={row.failed}
                      label={t('{count} failed', { count: row.failed })}
                    />
                    {showNext && (
                      <span className="w-40 truncate text-right text-gray-11">
                        {isNil(row.nextRun)
                          ? ''
                          : t('Next {time}', {
                              time: formatUtils.formatDateWithTime(
                                row.nextRun,
                                true,
                              ),
                            })}
                      </span>
                    )}
                  </span>
                </li>
              ))}
        </ul>
      )}
    </HomeSection>
  );
}

function RunCount({
  status,
  count,
  label,
}: {
  status: FlowRunStatus;
  count: number;
  label: string;
}) {
  const Icon = flowRunUtils.getStatusIcon(status);
  return (
    <span
      className={cn(
        'flex w-12 items-center gap-1',
        count === 0 ? 'text-gray-11' : 'text-gray-12',
      )}
    >
      <Icon
        className={cn(
          'size-3.5 shrink-0',
          count === 0 ? 'text-gray-11' : statusColors.of(status).text,
        )}
        aria-hidden
      />
      <span aria-hidden>{formatUtils.formatNumberCompact(count)}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

function buildRows({
  runs,
  flows,
  now,
}: {
  runs: FlowRun[];
  flows: PopulatedFlow[];
  now: Date;
}): WhatRanRow[] {
  const byFlow = new Map<string, WhatRanRow>();
  for (const run of runs) {
    const current = byFlow.get(run.flowId) ?? {
      flowId: run.flowId,
      name: run.flowVersion?.displayName || t('Untitled'),
      succeeded: 0,
      failed: 0,
      nextRun: null,
    };
    byFlow.set(run.flowId, {
      ...current,
      succeeded:
        current.succeeded + (run.status === FlowRunStatus.SUCCEEDED ? 1 : 0),
      failed:
        current.failed + (FAILED_RUN_STATUSES.includes(run.status) ? 1 : 0),
    });
  }
  for (const flow of flows) {
    const nextRun = nextRunUtils.nextRunAt({ flow, now });
    const current = byFlow.get(flow.id);
    if (current) {
      byFlow.set(flow.id, {
        ...current,
        name: flow.version.displayName || current.name,
        nextRun,
      });
    } else if (nextRun) {
      byFlow.set(flow.id, {
        flowId: flow.id,
        name: flow.version.displayName || t('Untitled'),
        succeeded: 0,
        failed: 0,
        nextRun,
      });
    }
  }
  return [...byFlow.values()].sort(
    (a, b) =>
      b.failed - a.failed ||
      b.succeeded + b.failed - (a.succeeded + a.failed) ||
      (a.nextRun?.getTime() ?? Infinity) - (b.nextRun?.getTime() ?? Infinity),
  );
}

async function listRunsSince({
  projectId,
  since,
}: {
  projectId: string;
  since: string;
}): Promise<FlowRun[]> {
  const pages: FlowRun[][] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await flowRunsApi.list({
      projectId,
      createdAfter: since,
      limit: PAGE_SIZE,
      cursor,
    });
    pages.push(
      result.data.filter(
        (run) => run.environment === RunEnvironment.PRODUCTION,
      ),
    );
    if (isNil(result.next)) {
      break;
    }
    cursor = result.next;
  }
  return pages.flat();
}

const EMPTY_RUNS: FlowRun[] = [];
const PAGE_SIZE = 1000;
const MAX_PAGES = 5;
const MAX_ROWS = 5;

type WhatRanRow = {
  flowId: string;
  name: string;
  succeeded: number;
  failed: number;
  nextRun: Date | null;
};
