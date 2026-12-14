import { FlowRunStatus } from '@activepieces/shared';

export function bulkRunsFilter({
  searchParams,
  selectedAll,
  selectedRunIds,
  excludedRunIds,
}: {
  searchParams: URLSearchParams;
  selectedAll: boolean;
  selectedRunIds: string[];
  excludedRunIds: Set<string>;
}) {
  const filteredRunIds = searchParams.getAll(RUN_IDS_QUERY_PARAM);
  const status = searchParams.getAll('status') as FlowRunStatus[];
  return {
    flowRunIds: selectedAll
      ? filteredRunIds.length > 0
        ? filteredRunIds
        : undefined
      : selectedRunIds,
    excludeFlowRunIds: selectedAll ? Array.from(excludedRunIds) : undefined,
    status: status.length > 0 ? status : undefined,
    flowId: searchParams.getAll('flowId'),
    createdAfter: searchParams.get('createdAfter') || undefined,
    createdBefore: searchParams.get('createdBefore') || undefined,
    failedStepName: searchParams.get('failedStepName') || undefined,
    failedStepMessage: searchParams.get('failedStepMessage') || undefined,
    includeArchived: searchParams.get('archivedAt') === 'true',
  };
}

export function bulkSelectionCount({
  searchParams,
  selectedAll,
  selectedCount,
  excludedCount,
}: {
  searchParams: URLSearchParams;
  selectedAll: boolean;
  selectedCount: number;
  excludedCount: number;
}) {
  if (!selectedAll) {
    return selectedCount;
  }
  const filteredRunIds = searchParams.getAll(RUN_IDS_QUERY_PARAM);
  return filteredRunIds.length > 0
    ? filteredRunIds.length - excludedCount
    : null;
}

export const RUN_IDS_QUERY_PARAM = 'flowRunIds';
