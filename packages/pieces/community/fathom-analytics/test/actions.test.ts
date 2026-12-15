import {
  ActionContext,
  AppConnectionType,
  AuthValidationServerContext,
  createMockActionContext,
  InputPropertyMap,
  SecretTextProperty,
  StaticPropsValue,
} from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEvent } from '../src/lib/actions/create-event';
import { createMilestone } from '../src/lib/actions/create-milestone';
import { createSite } from '../src/lib/actions/create-site';
import { deleteSite } from '../src/lib/actions/delete-site';
import { getAggregation } from '../src/lib/actions/get-aggregation';
import { getCurrentVisitors } from '../src/lib/actions/get-current-visitors';
import { getEventStats } from '../src/lib/actions/get-event-stats';
import { getPageviewStats } from '../src/lib/actions/get-pageview-stats';
import { getSite } from '../src/lib/actions/get-site';
import { listEvents } from '../src/lib/actions/list-events';
import { deleteEvent } from '../src/lib/actions/delete-event';
import { deleteMilestone } from '../src/lib/actions/delete-milestone';
import { getMilestone } from '../src/lib/actions/get-milestone';
import { listMilestones } from '../src/lib/actions/list-milestones';
import { listSites } from '../src/lib/actions/list-sites';
import { updateMilestone } from '../src/lib/actions/update-milestone';
import { updateSite } from '../src/lib/actions/update-site';
import { fathomAuth } from '../src/lib/auth';

const fetchMock = vi.fn();

function reply({ body, status = 200 }: { body: unknown; status?: number }) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
}

function sent({ index = 0 }: { index?: number } = {}) {
  const [url, init] = fetchMock.mock.calls[index];
  return { url: new URL(String(url)), init };
}

function run({ action, propsValue }: RunParams): Promise<unknown> {
  const base = createMockActionContext<InputPropertyMap>({ propsValue });
  const context: FathomActionContext = { ...base, auth: { type: AppConnectionType.SECRET_TEXT, secret_text: 'tok' } };
  return action.run(context);
}

function validationServer(): AuthValidationServerContext {
  return { apiUrl: 'http://localhost:3000', publicUrl: 'http://localhost:4200', mintOidcToken: async () => 'oidc' };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('auth', () => {
  it('validates against /token so read-only tokens pass', async () => {
    reply({ body: { name: 'ro', abilities: ['all-sites-readonly'] } });
    await expect(fathomAuth.validate?.({ auth: 'tok', server: validationServer() })).resolves.toEqual({ valid: true });
    expect(sent().url.pathname).toBe('/v1/token');
  });

  it('reports an invalid token on 401', async () => {
    reply({ status: 401, body: { error: 'Unauthenticated' } });
    await expect(fathomAuth.validate?.({ auth: 'bad', server: validationServer() })).resolves.toMatchObject({ valid: false, error: 'Invalid API token. Please check your Fathom API credentials.' });
  });
});

describe('actions', () => {
  it('get_site encodes the site id', async () => {
    reply({ body: { id: 'A B' } });
    await run({ action: getSite, propsValue: { site_id: 'A B/..' } });
    expect(sent().url.pathname).toBe('/v1/sites/A%20B%2F..');
  });

  it('create_event posts the chosen currency to the currency endpoint and refuses a missing one', async () => {
    reply({ body: { object: 'event', name: 'Signup', currency: 'none' } });
    await run({ action: createEvent, propsValue: { site_id: 'SITE', name: 'Signup', currency: 'none' } });
    const { url, init } = sent();
    expect(url.pathname).toBe('/v1/sites/SITE/events/currency');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ name: 'Signup', currency: 'none' });
    await expect(run({ action: createEvent, propsValue: { site_id: 'SITE', name: 'Signup' } })).rejects.toThrow('Currency is required.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('trims the API token before sending it', async () => {
    reply({ body: { id: 'S' } });
    const base = createMockActionContext<InputPropertyMap>({ propsValue: { site_id: 'S' } });
    const context: FathomActionContext = { ...base, auth: { type: AppConnectionType.SECRET_TEXT, secret_text: ' tok\n' } };
    await getSite.run(context);
    expect(sent().init.headers.Authorization).toBe('Bearer tok');
  });

  it('update_site changes only the password of a private site, and refuses it otherwise', async () => {
    reply({ body: { id: 'S', sharing: 'private' } });
    reply({ body: { id: 'S', sharing: 'private' } });
    await run({ action: updateSite, propsValue: { site_id: 'S', share_password: 'new' } });
    expect(sent({ index: 0 }).init.method).toBe('GET');
    const { url, init } = sent({ index: 1 });
    expect(url.pathname).toBe('/v1/sites/S');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ share_password: 'new' });
    reply({ body: { id: 'S', sharing: 'public' } });
    await expect(run({ action: updateSite, propsValue: { site_id: 'S', share_password: 'new' } })).rejects.toThrow(/private site/);
    await expect(run({ action: updateSite, propsValue: { site_id: 'S', share_password: '   ' } })).rejects.toThrow(/only spaces/);
    await expect(run({ action: updateSite, propsValue: { site_id: 'S', sharing: 'public', share_password: 'x' } })).rejects.toThrow(/only applies/);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('create_site refuses a password without private sharing', async () => {
    await expect(run({ action: createSite, propsValue: { name: 'n', share_password: 'x' } })).rejects.toThrow(/only applies/);
    await expect(run({ action: createSite, propsValue: { name: 'n', sharing: 'private', share_password: '   ' } })).rejects.toThrow(/only spaces/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('milestone actions send the documented method and path', async () => {
    reply({ body: { has_more: false, data: [] } });
    await run({ action: listMilestones, propsValue: { site_id: 'S', limit: 5 } });
    expect(sent({ index: 0 }).init.method).toBe('GET');
    expect(sent({ index: 0 }).url.pathname + sent({ index: 0 }).url.search).toBe('/v1/sites/S/milestones?limit=5');
    reply({ body: { id: 'M' } });
    await run({ action: getMilestone, propsValue: { site_id: 'S', milestone_id: 'M' } });
    expect(sent({ index: 1 }).init.method).toBe('GET');
    expect(sent({ index: 1 }).url.pathname).toBe('/v1/sites/S/milestones/M');
    reply({ body: { id: 'M', deleted: true } });
    await run({ action: deleteMilestone, propsValue: { site_id: 'S', milestone_id: 'M' } });
    expect(sent({ index: 2 }).init.method).toBe('DELETE');
    expect(sent({ index: 2 }).url.pathname).toBe('/v1/sites/S/milestones/M');
    reply({ body: { has_more: false, data: [] } });
    await run({ action: listSites, propsValue: { limit: 3 } });
    expect(sent({ index: 3 }).init.method).toBe('GET');
    expect(sent({ index: 3 }).url.pathname + sent({ index: 3 }).url.search).toBe('/v1/sites?limit=3');
  });

  it('refuses dot-segment IDs that would retarget the request', async () => {
    await expect(run({ action: deleteMilestone, propsValue: { site_id: 'S', milestone_id: '..' } })).rejects.toThrow('".." is not a valid ID.');
    await expect(run({ action: getSite, propsValue: { site_id: '.' } })).rejects.toThrow('"." is not a valid ID.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('converts a zoned timestamp to the site timezone and dedupes field grouping', async () => {
    reply({ body: { id: 'S', timezone: 'Asia/Kolkata' } });
    reply({ body: [] });
    await run({ action: getAggregation, propsValue: { entity: 'pageview', entity_id: 'S', aggregates: ['visits', 'visits'], date_from: '2024-01-01T00:00:00Z', date_to: '2024-01-02', field_grouping: ['browser', null, 'browser'] } });
    expect(sent({ index: 0 }).url.pathname).toBe('/v1/sites/S');
    const query = sent({ index: 1 }).url.searchParams;
    expect(query.get('date_from')).toBe('2024-01-01 05:30:00');
    expect(query.get('date_to')).toBe('2024-01-02 23:59:59');
    expect(query.get('field_grouping')).toBe('browser');
    expect(query.get('aggregates')).toBe('visits');
  });

  it('converts offsets to the Timezone prop when set, since Fathom then reports in it', async () => {
    reply({ body: [] });
    await run({ action: getAggregation, propsValue: { entity: 'pageview', entity_id: 'S', aggregates: ['visits'], timezone: ' America/New_York ', date_from: '2024-01-01T10:00:00+05:30', date_to: '2024-01-01 10:00:00+0530' } });
    const query = sent({ index: 0 }).url.searchParams;
    expect(query.get('timezone')).toBe('America/New_York');
    expect(query.get('date_from')).toBe('2023-12-31 23:30:00');
    expect(query.get('date_to')).toBe('2023-12-31 23:30:00');
    await expect(run({ action: getAggregation, propsValue: { entity: 'pageview', entity_id: 'S', aggregates: ['visits'], timezone: 'Europe/Londn', date_from: '2024-01-01T10:00:00Z' } })).rejects.toThrow(/not a valid IANA time zone/);
  });

  it('rejects impossible dates and times before any request', async () => {
    await expect(run({ action: createMilestone, propsValue: { site_id: 'S', name: 'n', milestone_date: '2024-02-30' } })).rejects.toThrow(/Milestone Date/);
    await expect(run({ action: getPageviewStats, propsValue: { site_id: 'S', date_from: '2024-01-01 25:99', date_to: '2024-01-02', metrics: ['visits'] } })).rejects.toThrow(/does not exist/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('list_events sends either cursor, never limit, and refuses both cursors', async () => {
    await expect(run({ action: listEvents, propsValue: { site_id: 'S', starting_after: 'a', ending_before: 'x' } })).rejects.toThrow(/not both/);
    reply({ body: { has_more: false, data: [] } });
    await run({ action: listEvents, propsValue: { site_id: 'S', limit: 5, starting_after: 'Signup' } });
    expect(sent().url.search).toBe('?starting_after=Signup');
    reply({ body: { has_more: false, data: [] } });
    await run({ action: listEvents, propsValue: { site_id: 'S', ending_before: 'Signup' } });
    expect(sent({ index: 1 }).url.search).toBe('?ending_before=Signup');
  });

  it('get_aggregation sends event aggregates, normalised dates, filters and multi grouping', async () => {
    reply({ body: { id: 'S', timezone: 'UTC' } });
    reply({ body: [{ conversions: '3' }] });
    const rows = await run({
      action: getAggregation,
      propsValue: {
        entity: 'event',
        site_id: 'S',
        entity_name: 'Signup',
        aggregates: ['conversions', 'value'],
        field_grouping: ['pathname', 'browser'],
        date_from: '2024-01-01T00:00:00.000000Z',
        date_to: '2024-01-31',
        filters: [{ property: 'pathname', operator: 'is', value: '/' }],
      },
    });
    expect(rows).toEqual([{ conversions: '3' }]);
    const params = sent({ index: 1 }).url.searchParams;
    expect(params.get('entity')).toBe('event');
    expect(params.get('site_id')).toBe('S');
    expect(params.get('entity_name')).toBe('Signup');
    expect(params.get('aggregates')).toBe('conversions,value');
    expect(params.get('field_grouping')).toBe('pathname,browser');
    expect(params.get('date_from')).toBe('2024-01-01 00:00:00');
    expect(params.get('date_to')).toBe('2024-01-31 23:59:59');
    expect(params.get('filters')).toBe('[{"property":"pathname","operator":"is","value":"/"}]');
    expect(params.has('limit')).toBe(false);
  });

  it('get_aggregation accepts a legacy string field grouping and rejects browser_version before calling', async () => {
    reply({ body: [] });
    await run({ action: getAggregation, propsValue: { entity: 'pageview', entity_id: 'S', aggregates: ['pageviews'], field_grouping: 'pathname' } });
    expect(sent().url.searchParams.get('field_grouping')).toBe('pathname');
    expect(sent().url.searchParams.get('entity_id')).toBe('S');
    await expect(run({ action: getAggregation, propsValue: { entity: 'pageview', entity_id: 'S', aggregates: ['pageviews'], field_grouping: 'browser_version' } })).rejects.toThrow(/no longer supported/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('get_aggregation rejects aggregates of the wrong entity and limits over 1000', async () => {
    await expect(run({ action: getAggregation, propsValue: { entity: 'event', site_id: 'S', entity_name: 'E', aggregates: ['pageviews'] } })).rejects.toThrow(/do not apply/);
    await expect(run({ action: getAggregation, propsValue: { entity: 'pageview', entity_id: 'S', aggregates: ['pageviews'], limit: 5000 } })).rejects.toThrow(/between 1 and 1000/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('get_pageview_stats builds a pathname filter', async () => {
    reply({ body: [] });
    await run({ action: getPageviewStats, propsValue: { site_id: 'S', date_from: '2024-01-01', date_to: '2024-01-07', metrics: ['visits'], pathname: '/pricing', date_grouping: 'day' } });
    const params = sent().url.searchParams;
    expect(params.get('entity_id')).toBe('S');
    expect(params.get('filters')).toBe('[{"property":"pathname","operator":"is","value":"/pricing"}]');
    expect(params.get('sort_by')).toBe('timestamp:asc');
    expect(params.get('limit')).toBe('1000');
  });

  it('get_pageview_stats fails when an empty Limit would cut rows, and honours a set Limit', async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ visits: '1', date: String(i) }));
    reply({ body: full });
    reply({ body: [{ visits: '1', date: '1500' }] });
    await expect(run({ action: getPageviewStats, propsValue: { site_id: 'S', date_from: '2022-01-01', date_to: '2025-01-01', metrics: ['visits'], date_grouping: 'day' } })).rejects.toThrow(/maximum of 1000 rows/);
    reply({ body: full.slice(0, 10) });
    await expect(run({ action: getPageviewStats, propsValue: { site_id: 'S', date_from: '2022-01-01', date_to: '2025-01-01', metrics: ['visits'], date_grouping: 'day', limit: 10 } })).resolves.toHaveLength(10);
    expect(sent({ index: 2 }).url.searchParams.get('limit')).toBe('10');
  });

  it('get_pageview_stats returns a complete 1000-row report when the last row is the newest date', async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ visits: '1', date: String(i) }));
    reply({ body: full });
    reply({ body: [{ visits: '1', date: '999' }] });
    await expect(run({ action: getPageviewStats, propsValue: { site_id: 'S', date_from: '2022-01-01', date_to: '2025-01-01', metrics: ['visits'], date_grouping: 'day' } })).resolves.toHaveLength(1000);
    expect(sent({ index: 1 }).url.searchParams.get('sort_by')).toBe('timestamp:desc');
  });

  it('get_event_stats queries one event', async () => {
    reply({ body: [] });
    await run({ action: getEventStats, propsValue: { site_id: 'S', event_name: 'Buy', date_from: '2024-01-01', date_to: '2024-01-07', metrics: ['conversions'] } });
    const params = sent().url.searchParams;
    expect(params.get('entity')).toBe('event');
    expect(params.get('entity_name')).toBe('Buy');
    expect(params.get('limit')).toBe('1000');
  });

  it('get_event_stats fails instead of returning a cut-off report', async () => {
    reply({ body: Array.from({ length: 1000 }, (_, i) => ({ conversions: '1', date: String(i) })) });
    reply({ body: [{ conversions: '1', date: '1500' }] });
    await expect(run({ action: getEventStats, propsValue: { site_id: 'S', event_name: 'Buy', date_from: '2022-01-01', date_to: '2025-01-01', metrics: ['conversions'], date_grouping: 'day' } })).rejects.toThrow(/maximum of 1000 rows/);
    expect(sent({ index: 1 }).url.searchParams.get('sort_by')).toBe('timestamp:desc');
  });

  it('get_event_stats returns a complete report of exactly 1000 rows', async () => {
    reply({ body: Array.from({ length: 1000 }, (_, i) => ({ conversions: '1', date: String(i) })) });
    reply({ body: [{ conversions: '1', date: '999' }] });
    await expect(run({ action: getEventStats, propsValue: { site_id: 'S', event_name: 'Buy', date_from: '2022-01-01', date_to: '2024-09-26', metrics: ['conversions'], date_grouping: 'day' } })).resolves.toHaveLength(1000);
  });

  it('get_current_visitors sends site_id and detailed', async () => {
    reply({ body: { total: 2 } });
    await run({ action: getCurrentVisitors, propsValue: { site_id: 'S', detailed: true } });
    expect(sent().url.search).toBe('?site_id=S&detailed=true');
  });

  it('create_site requires a password for private sharing and strips unknown fields from output', async () => {
    await expect(run({ action: createSite, propsValue: { name: 'n', sharing: 'private' } })).rejects.toThrow(/Share Password is required/);
    reply({ body: { id: 'N', object: 'site', name: 'n', sharing: 'private', share_password: 'pw', timezone: 'Etc/UTC', created_at: 'x' } });
    const site = await run({ action: createSite, propsValue: { name: 'n', sharing: 'private', share_password: 'pw' } });
    expect(site).not.toHaveProperty('share_password');
    expect(JSON.parse(sent().init.body)).toEqual({ name: 'n', sharing: 'private', share_password: 'pw' });
  });

  it('update_site sends only the fields given and refuses an empty update', async () => {
    await expect(run({ action: updateSite, propsValue: { site_id: 'S' } })).rejects.toThrow(/at least one field/);
    reply({ body: { id: 'S', name: 'new' } });
    await run({ action: updateSite, propsValue: { site_id: 'S', name: 'new' } });
    expect(sent().url.pathname).toBe('/v1/sites/S');
    expect(JSON.parse(sent().init.body)).toEqual({ name: 'new' });
  });

  it('delete_site sends DELETE', async () => {
    reply({ body: { id: 'S', object: 'site', deleted: true } });
    await run({ action: deleteSite, propsValue: { site_id: 'S' } });
    expect(sent().init.method).toBe('DELETE');
  });

  it('delete_event sends DELETE with the name and passes the vendor body through', async () => {
    reply({ body: { object: 'event', name: 'Sign up', deleted: true } });
    const result = await run({ action: deleteEvent, propsValue: { site_id: 'S', name: 'Sign up' } });
    expect(sent().url.toString()).toBe('https://api.usefathom.com/v1/sites/S/events?name=Sign+up');
    expect(sent().init.method).toBe('DELETE');
    expect(result).toEqual({ object: 'event', name: 'Sign up', deleted: true });
  });

  it('get_aggregation pageview falls back to site_id when entity_id is empty', async () => {
    reply({ body: [] });
    await run({ action: getAggregation, propsValue: { entity: 'pageview', site_id: 'S2', aggregates: ['visits'] } });
    expect(sent().url.searchParams.get('entity_id')).toBe('S2');
    await expect(run({ action: getAggregation, propsValue: { entity: 'pageview', aggregates: ['visits'] } })).rejects.toThrow(/Site ID \(for Pageviews\) is required/);
  });

  it('milestones validate name length and date', async () => {
    await expect(run({ action: createMilestone, propsValue: { site_id: 'S', name: 'x'.repeat(31), milestone_date: '2024-01-01' } })).rejects.toThrow(/30 characters/);
    await expect(run({ action: createMilestone, propsValue: { site_id: 'S', name: 'Launch', milestone_date: '01/02/2024' } })).rejects.toThrow(/Milestone Date/);
    reply({ body: { id: 'm1' } });
    await run({ action: updateMilestone, propsValue: { site_id: 'S', milestone_id: 'm/1', name: 'Launch', milestone_date: '2024-01-01' } });
    expect(sent().url.pathname).toBe('/v1/sites/S/milestones/m%2F1');
    expect(JSON.parse(sent().init.body)).toEqual({ name: 'Launch', milestone_date: '2024-01-01' });
  });
});

type FathomActionContext = ActionContext<SecretTextProperty<true>, InputPropertyMap>;

type RunParams = {
  action: { run(context: FathomActionContext): Promise<unknown> };
  propsValue: StaticPropsValue<InputPropertyMap>;
};
