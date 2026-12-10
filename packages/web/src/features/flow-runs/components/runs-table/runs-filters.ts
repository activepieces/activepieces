import { FlowRunStatus } from '@activepieces/shared';
import dayjs from 'dayjs';
import { t } from 'i18next';

import {
  CURSOR_QUERY_PARAM,
  LIMIT_QUERY_PARAM,
} from '@/components/custom/data-table';
import { getDefaultRange } from '@/components/custom/date-time-picker-range';
import { DEFAULT_DATE_PRESET } from '@/features/flow-runs/hooks/flow-run-hooks';
import { flowRunUtils } from '@/features/flow-runs/utils/flow-run-utils';

function expandStatuses(statuses: FlowRunStatus[]): FlowRunStatus[] {
  if (!statuses.includes(FlowRunStatus.FAILED)) {
    return statuses;
  }
  return Array.from(new Set([...statuses, ...FAILURE_KINDS]));
}

function read(searchParams: URLSearchParams) {
  const statuses = searchParams.getAll(PARAM.status).filter(isFlowRunStatus);
  return {
    status: expandStatuses(statuses),
    flowId: searchParams.getAll(PARAM.flowId),
    createdAfter: searchParams.get(PARAM.createdAfter) ?? undefined,
    createdBefore: searchParams.get(PARAM.createdBefore) ?? undefined,
    failedStepName: searchParams.get(PARAM.failedStepName) || undefined,
    failedStepMessage: searchParams.get(PARAM.failedStepMessage) || undefined,
    includeArchived: searchParams.get(PARAM.archivedAt) === 'true',
    flowRunIds: searchParams.getAll(RUN_IDS_QUERY_PARAM),
    cursor: searchParams.get(CURSOR_QUERY_PARAM) ?? undefined,
    limit: Number(searchParams.get(LIMIT_QUERY_PARAM) ?? DEFAULT_LIMIT),
  };
}

function isDefaultDateRange(searchParams: URLSearchParams): boolean {
  const from = searchParams.get(PARAM.createdAfter);
  const to = searchParams.get(PARAM.createdBefore);
  if (!from || !to) {
    return true;
  }
  const range = getDefaultRange(DEFAULT_DATE_PRESET);
  return (
    dayjs(from).isSame(range.from, 'day') && dayjs(to).isSame(range.to, 'day')
  );
}

function hasActiveFilters(searchParams: URLSearchParams): boolean {
  const narrowing = [
    PARAM.status,
    PARAM.flowId,
    PARAM.failedStepName,
    PARAM.failedStepMessage,
    PARAM.archivedAt,
  ];
  return (
    narrowing.some((key) => searchParams.getAll(key).some((v) => v !== '')) ||
    !isDefaultDateRange(searchParams)
  );
}

function withDefaultDateRange(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  const range = getDefaultRange(DEFAULT_DATE_PRESET);
  next.set(PARAM.createdAfter, range.from.toISOString());
  next.set(PARAM.createdBefore, range.to.toISOString());
  return next;
}

function cleared(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  const limit = params.get(LIMIT_QUERY_PARAM);
  if (limit) {
    next.set(LIMIT_QUERY_PARAM, limit);
  }
  return withDefaultDateRange(next);
}

function statusOptions() {
  const option = (status: FlowRunStatus, label: string) => ({
    value: status,
    label,
    icon: flowRunUtils.getStatusIcon(status),
  });
  const failedWith = (status: FlowRunStatus) =>
    option(status, flowRunUtils.getFailureKindReason(status) ?? '');
  return [
    option(FlowRunStatus.SUCCEEDED, t('Succeeded')),
    option(FlowRunStatus.FAILED, t('Failed')),
    failedWith(FlowRunStatus.MEMORY_LIMIT_EXCEEDED),
    failedWith(FlowRunStatus.QUOTA_EXCEEDED),
    failedWith(FlowRunStatus.LOG_SIZE_EXCEEDED),
    failedWith(FlowRunStatus.INTERNAL_ERROR),
    option(FlowRunStatus.TIMEOUT, t('Timed out')),
    option(FlowRunStatus.RUNNING, t('Running')),
    option(FlowRunStatus.QUEUED, t('Queued')),
    option(FlowRunStatus.PAUSED, t('Paused')),
    option(FlowRunStatus.CANCELED, t('Stopped')),
  ];
}

function activeFilterNames(searchParams: URLSearchParams): string[] {
  const has = (key: string) =>
    searchParams.getAll(key).some((value) => value !== '');
  return [
    has(PARAM.flowId) && t('Flow'),
    has(PARAM.status) && t('Status'),
    has(PARAM.failedStepMessage) && t('Search errors'),
    !isDefaultDateRange(searchParams) && t('Date range'),
    has(PARAM.archivedAt) && t('Show archived'),
  ].filter((name): name is string => !!name);
}

function failedStatuses(): FlowRunStatus[] {
  return Object.values(FlowRunStatus).filter(flowRunUtils.isBadgedFailed);
}

function isFlowRunStatus(value: string): value is FlowRunStatus {
  return Object.values<string>(FlowRunStatus).includes(value);
}

const FAILURE_KINDS = [
  FlowRunStatus.MEMORY_LIMIT_EXCEEDED,
  FlowRunStatus.QUOTA_EXCEEDED,
  FlowRunStatus.LOG_SIZE_EXCEEDED,
  FlowRunStatus.INTERNAL_ERROR,
];

const DEFAULT_LIMIT = 10;

export const RUN_IDS_QUERY_PARAM = 'flowRunIds';

export const PARAM = {
  status: 'status',
  flowId: 'flowId',
  createdAfter: 'createdAfter',
  createdBefore: 'createdBefore',
  failedStepName: 'failedStepName',
  failedStepMessage: 'failedStepMessage',
  archivedAt: 'archivedAt',
} as const;

export const runsFilters = {
  read,
  hasActiveFilters,
  isDefaultDateRange,
  withDefaultDateRange,
  cleared,
  statusOptions,
  isFlowRunStatus,
  failedStatuses,
  activeFilterNames,
};
