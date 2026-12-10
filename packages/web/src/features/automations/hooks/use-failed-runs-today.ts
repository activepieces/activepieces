import { FlowRun, isNil, RunEnvironment } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useMemo } from 'react';

import { FAILED_RUN_STATUSES, flowRunsApi } from '@/features/flow-runs';

export function useFailedRunsToday({
  projectId,
  enabled,
}: {
  projectId: string;
  enabled: boolean;
}) {
  const range = useMemo(
    () => ({
      since: dayjs().startOf('day').toISOString(),
      until: dayjs().endOf('day').toISOString(),
    }),
    [],
  );
  const query = useQuery({
    queryKey: ['flow-list-failed-runs', projectId, range.since],
    queryFn: () => listFailedRunsSince({ projectId, since: range.since }),
    enabled,
    staleTime: 60_000,
  });

  const counts = useMemo(() => {
    const runs = query.data ?? [];
    return runs.reduce((map, run) => {
      map.set(run.flowId, (map.get(run.flowId) ?? 0) + 1);
      return map;
    }, new Map<string, number>());
  }, [query.data]);

  return {
    counts,
    range,
    runs: query.data ?? EMPTY_RUNS,
    isLoading: query.isLoading,
    isLoadingError: query.isLoadingError,
    refetch: query.refetch,
  };
}

async function listFailedRunsSince({
  projectId,
  since,
}: {
  projectId: string;
  since: string;
}): Promise<FlowRun[]> {
  const runs: FlowRun[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await flowRunsApi.list({
      projectId,
      status: FAILED_RUN_STATUSES,
      createdAfter: since,
      limit: PAGE_SIZE,
      cursor,
    });
    // Production runs only: test runs from the builder never count as failed.
    runs.push(
      ...result.data.filter(
        (run) => run.environment === RunEnvironment.PRODUCTION,
      ),
    );
    if (isNil(result.next)) {
      break;
    }
    cursor = result.next;
  }
  return runs;
}

const EMPTY_RUNS: FlowRun[] = [];
const PAGE_SIZE = 1000;
const MAX_PAGES = 10;
