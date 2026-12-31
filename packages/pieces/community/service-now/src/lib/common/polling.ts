import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { ServiceNowRecord } from './types';

dayjs.extend(utc);

const HOUR_IN_MS = 3600000;
const TEST_LIMIT = 10;
const POLL_LIMIT = 1000;

export const servicenowPolling = { buildQuery, toEpochMS, getLimit, wasCreatedAfterLastFetch, toPollItems };

function buildQuery({ field, filter, lastFetchEpochMS, nowEpochMS }: BuildQueryParams): string {
  const dateClauses =
    lastFetchEpochMS === 0 ? [] : [`${field}RELATIVEGT@hour@ago@${hoursToLookBack({ lastFetchEpochMS, nowEpochMS })}`];
  const filterClauses = filter ? [filter] : [];
  return [...dateClauses, `ORDERBYDESC${field}`, ...filterClauses].join('^');
}

function hoursToLookBack({ lastFetchEpochMS, nowEpochMS }: { lastFetchEpochMS: number; nowEpochMS: number }): number {
  return Math.max(1, Math.ceil((nowEpochMS - lastFetchEpochMS) / HOUR_IN_MS) + 1);
}

function toEpochMS({ value }: { value: string | undefined }): number | undefined {
  if (!value) {
    return undefined;
  }
  const epochMS = dayjs.utc(value).valueOf();
  return Number.isNaN(epochMS) ? undefined : epochMS;
}

function getLimit({ lastFetchEpochMS }: { lastFetchEpochMS: number }): number {
  return lastFetchEpochMS === 0 ? TEST_LIMIT : POLL_LIMIT;
}

function wasCreatedAfterLastFetch({ createdOn, lastFetchEpochMS }: { createdOn: string | undefined; lastFetchEpochMS: number }): boolean {
  const createdEpochMS = toEpochMS({ value: createdOn });
  return lastFetchEpochMS !== 0 && createdEpochMS !== undefined && createdEpochMS > lastFetchEpochMS;
}

function toPollItems({ records, field, lastFetchEpochMS }: ToPollItemsParams): PollItem[] {
  if (lastFetchEpochMS === 0) {
    return records.map((record) => ({ epochMilliSeconds: toEpochMS({ value: record[field] }) ?? 0, data: record }));
  }
  const items = records.flatMap((record) => {
    const epochMilliSeconds = toEpochMS({ value: record[field] });
    return epochMilliSeconds === undefined ? [] : [{ epochMilliSeconds, data: record }];
  });
  if (records.length > 0 && items.length === 0) {
    throw new Error(
      `ServiceNow returned no ${field} value for these records. Give the connected user read access to that field.`
    );
  }
  return items;
}

type BuildQueryParams = {
  field: 'sys_created_on' | 'sys_updated_on';
  filter: string | undefined;
  lastFetchEpochMS: number;
  nowEpochMS: number;
};

type ToPollItemsParams = {
  records: ServiceNowRecord[];
  field: 'sys_created_on' | 'sys_updated_on';
  lastFetchEpochMS: number;
};

type PollItem = {
  epochMilliSeconds: number;
  data: ServiceNowRecord;
};
