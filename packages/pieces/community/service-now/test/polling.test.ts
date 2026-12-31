import { describe, expect, it } from 'vitest';
import { servicenowPolling } from '../src/lib/common/polling';

const NOW = Date.UTC(2026, 0, 2, 12, 0, 0);

describe('servicenowPolling', () => {
  it('sends no date clause and a small limit on a test run', () => {
    expect(
      servicenowPolling.buildQuery({ field: 'sys_created_on', filter: undefined, lastFetchEpochMS: 0, nowEpochMS: NOW })
    ).toBe('ORDERBYDESCsys_created_on');
    expect(
      servicenowPolling.buildQuery({ field: 'sys_created_on', filter: 'priority=1', lastFetchEpochMS: 0, nowEpochMS: NOW })
    ).toBe('ORDERBYDESCsys_created_on^priority=1');
    expect(servicenowPolling.getLimit({ lastFetchEpochMS: 0 })).toBe(10);
  });

  it('puts the relative date clause and the order before the filter', () => {
    const lastFetchEpochMS = NOW - 90 * 60 * 1000;

    expect(
      servicenowPolling.buildQuery({
        field: 'sys_updated_on',
        filter: 'priority=1^ORstate=2',
        lastFetchEpochMS,
        nowEpochMS: NOW,
      })
    ).toBe('sys_updated_onRELATIVEGT@hour@ago@3^ORDERBYDESCsys_updated_on^priority=1^ORstate=2');
    expect(servicenowPolling.getLimit({ lastFetchEpochMS })).toBe(1000);
  });

  it('never looks back less than one hour when the checkpoint is in the future', () => {
    expect(
      servicenowPolling.buildQuery({
        field: 'sys_created_on',
        filter: undefined,
        lastFetchEpochMS: NOW + 5 * 60 * 60 * 1000,
        nowEpochMS: NOW,
      })
    ).toBe('sys_created_onRELATIVEGT@hour@ago@1^ORDERBYDESCsys_created_on');
  });

  it('reads ServiceNow timestamps as UTC', () => {
    expect(servicenowPolling.toEpochMS({ value: '2026-01-02 12:00:00' })).toBe(NOW);
  });

  it('returns no time for a missing, empty or unreadable timestamp', () => {
    expect(servicenowPolling.toEpochMS({ value: undefined })).toBeUndefined();
    expect(servicenowPolling.toEpochMS({ value: '' })).toBeUndefined();
    expect(servicenowPolling.toEpochMS({ value: 'not a date' })).toBeUndefined();
  });

  it('skips a record without a date when others have one', () => {
    const dated = { sys_id: 'dated', sys_created_on: '2026-01-02 12:00:00' };
    const undated = { sys_id: 'undated' };

    expect(
      servicenowPolling.toPollItems({ records: [undated, dated], field: 'sys_created_on', lastFetchEpochMS: NOW - 1000 })
    ).toEqual([{ epochMilliSeconds: NOW, data: dated }]);
  });

  it('fails and names the field when no record has a date', () => {
    expect(() =>
      servicenowPolling.toPollItems({
        records: [{ sys_id: 'undated' }, { sys_id: 'empty', sys_updated_on: '' }],
        field: 'sys_updated_on',
        lastFetchEpochMS: NOW,
      })
    ).toThrow('ServiceNow returned no sys_updated_on value for these records.');
  });

  it('returns nothing for no records', () => {
    expect(servicenowPolling.toPollItems({ records: [], field: 'sys_created_on', lastFetchEpochMS: NOW })).toEqual([]);
  });

  it('keeps records without a date on a test run', () => {
    const undated = { sys_id: 'undated' };

    expect(
      servicenowPolling.toPollItems({ records: [undated], field: 'sys_created_on', lastFetchEpochMS: 0 })
    ).toEqual([{ epochMilliSeconds: 0, data: undated }]);
  });

  it('keeps records whose creation time is missing or empty', () => {
    expect(servicenowPolling.wasCreatedAfterLastFetch({ createdOn: undefined, lastFetchEpochMS: NOW })).toBe(false);
    expect(servicenowPolling.wasCreatedAfterLastFetch({ createdOn: '', lastFetchEpochMS: NOW })).toBe(false);
  });

  it('flags records created after the last fetch, except on a test run', () => {
    const createdOn = '2026-01-02 12:00:00';

    expect(servicenowPolling.wasCreatedAfterLastFetch({ createdOn, lastFetchEpochMS: NOW - 1000 })).toBe(true);
    expect(servicenowPolling.wasCreatedAfterLastFetch({ createdOn, lastFetchEpochMS: NOW })).toBe(false);
    expect(servicenowPolling.wasCreatedAfterLastFetch({ createdOn, lastFetchEpochMS: 0 })).toBe(false);
  });
});
