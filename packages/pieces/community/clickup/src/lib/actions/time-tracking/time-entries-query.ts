import dayjs from 'dayjs';
import qs from 'qs';

function build({ assignee, startDate, endDate, includeTaskTags, includeLocationNames, ...place }: TimeEntriesQueryParams): string {
  return decodeURIComponent(
    qs.stringify({
      assignee: toList(assignee)?.join(',') || undefined,
      include_task_tags: includeTaskTags,
      include_location_names: includeLocationNames,
      ...dateRange({ startDate, endDate }),
      ...scope(place),
    })
  );
}

function dateRange({ startDate, endDate }: DateRangeParams): Record<string, number> {
  const start: Record<string, number> = startDate
    ? { start_date: dayjs(startDate).valueOf() }
    : {};
  if (!endDate) {
    return start;
  }
  const end = dayjs(endDate).valueOf();
  return { start_date: end - DEFAULT_WINDOW_MS, ...start, end_date: end };
}

function toList(assignee: unknown): unknown[] | undefined {
  if (assignee === undefined || assignee === null) {
    return undefined;
  }
  return Array.isArray(assignee) ? assignee : [assignee];
}

function scope({ taskId, listId, folderId, spaceId }: ScopeParams): Record<string, unknown> {
  if (taskId) {
    return { task_id: taskId };
  }
  if (listId) {
    return { list_id: listId };
  }
  if (folderId) {
    return { folder_id: folderId };
  }
  return spaceId ? { space_id: spaceId } : {};
}

const DEFAULT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export const timeEntriesQuery = { build };

type DateRangeParams = { startDate?: string; endDate?: string };
type ScopeParams = {
  taskId?: unknown;
  listId?: unknown;
  folderId?: unknown;
  spaceId?: unknown;
};
type TimeEntriesQueryParams = DateRangeParams &
  ScopeParams & {
    assignee?: unknown;
    includeTaskTags?: boolean;
    includeLocationNames?: boolean;
  };
