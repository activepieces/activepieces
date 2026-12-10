import { FAILED_STATES } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useMemo } from 'react';

import { flowRunsApi } from '@/features/flow-runs';

export function useFailedRunsToday({
  projectId,
  enabled,
}: {
  projectId: string;
  enabled: boolean;
}) {
  const since = useMemo(() => dayjs().startOf('day').toISOString(), []);
  const query = useQuery({
    queryKey: ['flow-list-failed-runs', projectId, since],
    queryFn: () =>
      flowRunsApi.list({
        projectId,
        status: FAILED_STATES,
        createdAfter: since,
        limit: FAILED_RUNS_LIMIT,
      }),
    enabled,
    staleTime: 60_000,
  });

  const counts = useMemo(() => {
    const runs = query.data?.data ?? [];
    return runs.reduce((map, run) => {
      map.set(run.flowId, (map.get(run.flowId) ?? 0) + 1);
      return map;
    }, new Map<string, number>());
  }, [query.data]);

  return { counts, since };
}

const FAILED_RUNS_LIMIT = 1000;
