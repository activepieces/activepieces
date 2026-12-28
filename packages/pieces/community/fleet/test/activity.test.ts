import { describe, expect, it } from 'vitest';
import { fleetActivity } from '../src/lib/common/activity';
import { newActivityWebhook } from '../src/lib/triggers/new-activity-webhook';

describe('normaliseActivity', () => {
  it('maps API items', () => {
    expect(fleetActivity.normaliseActivity({ id: 5, created_at: '2026-01-01T00:00:00Z', type: 'ran_script', actor_id: 1, actor_full_name: 'A', actor_email: 'a@x.com', fleet_initiated: true, details: { host_id: 2 } })).toEqual({
      id: 5, type: 'ran_script', created_at: '2026-01-01T00:00:00Z', actor_id: 1, actor_full_name: 'A', actor_email: 'a@x.com', fleet_initiated: true, details: { host_id: 2 },
    });
  });
  it('maps webhook payloads (timestamp, no id)', () => {
    expect(fleetActivity.normaliseActivity({ timestamp: '2026-01-01T00:00:00Z', type: 'locked_host', actor_id: null, actor_full_name: 'Fleet', actor_email: null, details: null })).toEqual({
      id: null, type: 'locked_host', created_at: '2026-01-01T00:00:00Z', actor_id: null, actor_full_name: 'Fleet', actor_email: null, fleet_initiated: false, details: {},
    });
  });
  it('rejects non-activities', () => {
    expect(fleetActivity.normaliseActivity('x')).toBeNull();
    expect(fleetActivity.normaliseActivity([])).toBeNull();
    expect(fleetActivity.normaliseActivity({ id: 1 })).toBeNull();
  });
});

describe('type filter', () => {
  it('merges selected and other types', () => {
    const filter = fleetActivity.buildTypeFilter({ selected: ['ran_script'], other: ' new_type, other_type ' });
    expect(filter).toEqual(new Set(['ran_script', 'new_type', 'other_type']));
    expect(fleetActivity.buildTypeFilter({ selected: [], other: '' })).toBeNull();
    expect(fleetActivity.buildTypeFilter({ selected: undefined, other: undefined })).toBeNull();
  });
});

describe('webhook', () => {
  const body = { timestamp: 't', type: 'ran_script', details: {} };
  it('drops wrong or missing secret', () => {
    expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'nope' }, sharedSecret: 's3', filter: null })).toEqual([]);
    expect(newActivityWebhook.handleWebhook({ body, queryParams: {}, sharedSecret: 's3', filter: null })).toEqual([]);
    expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 's3' }, sharedSecret: 's3', filter: null })).toHaveLength(1);
  });
  it('filters by type and ignores bad bodies', () => {
    expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'k' }, sharedSecret: 'k', filter: new Set(['locked_host']) })).toEqual([]);
    expect(newActivityWebhook.handleWebhook({ body: 'junk', queryParams: { secret: 'k' }, sharedSecret: 'k', filter: null })).toEqual([]);
  });
});
