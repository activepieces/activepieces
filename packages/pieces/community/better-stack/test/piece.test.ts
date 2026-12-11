import { afterEach, describe, expect, it, vi } from 'vitest';
import { betterStack } from '../src';
import { acknowledgeIncidentAction, resolveIncidentAction } from '../src/lib/actions/acknowledge-resolve-incident';
import { createHeartbeatAction } from '../src/lib/actions/create-heartbeat';
import { createIncidentAction } from '../src/lib/actions/create-incident';
import { createMonitorAction } from '../src/lib/actions/create-monitor';
import { deleteMonitorAction } from '../src/lib/actions/delete-monitor';
import { findHeartbeatsAction } from '../src/lib/actions/find-heartbeats';
import { findIncidentsAction } from '../src/lib/actions/find-incidents';
import { findMonitorsAction } from '../src/lib/actions/find-monitors';
import { getIncidentAction } from '../src/lib/actions/get-incident';
import { getMonitorAction } from '../src/lib/actions/get-monitor';
import { pauseMonitorAction, resumeMonitorAction } from '../src/lib/actions/pause-resume-monitor';
import { updateMonitorAction } from '../src/lib/actions/update-monitor';
import { betterStackAuth } from '../src/lib/auth';
import { betterStackTriggers } from '../src/lib/triggers/events';
import { call, makeContext, makeStore, record, stubApi, TOKEN } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

const MONITOR = record({
  id: '225493',
  type: 'monitor',
  attributes: {
    url: 'https://example.com',
    monitor_type: 'status',
    pronounceable_name: 'Acme homepage',
    paused: false,
    check_frequency: 180,
    request_headers: [{ name: 'X-Api-Key', value: 'header-secret' }],
    expected_status_codes: [200, 201],
    regions: ['us', 'eu'],
    escalation_policy_id: null,
    status: 'up',
    metadata: { Service: [{ type: 'String', value: 'Checkout' }] },
  },
  relationships: { escalation_policy: { data: null } },
});

const INCIDENT = record({
  id: '987',
  type: 'incident',
  attributes: {
    name: 'Acme homepage',
    cause: 'Status 404',
    status: 'Acknowledged',
    url: 'https://example.com/',
    regions: ['us', 'eu'],
    started_at: '2026-11-02T17:37:56.662Z',
    acknowledged_at: '2026-11-02T17:41:10.000Z',
    acknowledged_by: { name: 'Jane Doe', email: 'jane@example.com' },
    resolved_at: null,
    resolved_by: null,
    metadata: {},
    team_id: 't123',
    team_name: 'Production',
  },
  relationships: { monitor: { data: { id: '225493', type: 'monitor' } }, heartbeat: { data: null } },
});

const FLAT_INCIDENT = {
  id: '987',
  monitor_id: '225493',
  heartbeat_id: null,
  name: 'Acme homepage',
  cause: 'Status 404',
  status: 'Acknowledged',
  url: 'https://example.com/',
  regions: 'us, eu',
  started_at: '2026-11-02T17:37:56.662Z',
  acknowledged_at: '2026-11-02T17:41:10.000Z',
  acknowledged_by_name: 'Jane Doe',
  acknowledged_by_email: 'jane@example.com',
  resolved_at: null,
  resolved_by_name: null,
  resolved_by_email: null,
  metadata: '{}',
  team_id: 't123',
  team_name: 'Production',
};

const LAST_PAGE = { first: 'https://incidents.betterstack.com/api/v4/monitors?page=1', last: 'https://incidents.betterstack.com/api/v4/monitors?page=1', prev: null, next: null, total_count: 1 };

describe('piece', () => {
  it('tags every action and trigger for the builder and for agents', () => {
    const actions = Object.values(betterStack.actions()).filter((action) => action.name !== 'custom_api_call');
    expect(actions.map((action) => action.name).sort()).toEqual([
      'acknowledge_incident',
      'create_heartbeat',
      'create_incident',
      'create_monitor',
      'delete_monitor',
      'find_heartbeats',
      'find_incidents',
      'find_monitors',
      'get_incident',
      'get_monitor',
      'pause_monitor',
      'resolve_incident',
      'resume_monitor',
      'update_monitor',
    ]);
    expect(Object.keys(betterStack.actions())).toContain('custom_api_call');
    for (const action of actions) {
      expect(action.audience, action.name).toBe('both');
      expect(action.classification, action.name).toBeDefined();
      expect(action.aiMetadata?.description.length, action.name).toBeGreaterThan(40);
      expect(typeof action.aiMetadata?.idempotent, action.name).toBe('boolean');
    }
    expect(actions.filter((action) => action.classification === 'DESTRUCTIVE').map((action) => action.name)).toEqual(['delete_monitor']);
    const triggers = Object.values(betterStack.triggers());
    expect(triggers.map((trigger) => trigger.name).sort()).toEqual([
      'incident_acknowledged',
      'incident_reopened',
      'incident_resolved',
      'monitor_changed',
      'new_incident',
      'new_incident_comment',
    ]);
    for (const trigger of triggers) {
      expect(trigger.classification, trigger.name).toBe('READ');
      expect(trigger.aiMetadata?.description.length, trigger.name).toBeGreaterThan(40);
      expect(trigger.sampleData, trigger.name).toMatchObject({ event: expect.any(String), id: expect.any(String), team_name: 'Production' });
    }
  });
});

describe('connection', () => {
  it('checks the token with one monitor from the documented host, and explains a refused token', async () => {
    const calls = stubApi({ 'GET /v4/monitors': { body: { data: [], pagination: LAST_PAGE } } });
    expect(await call({ fn: betterStackAuth.validate, ctx: { auth: TOKEN } })).toEqual({ valid: true });
    expect(calls[0]).toMatchObject({ origin: 'https://incidents.betterstack.com', query: { per_page: '1' } });
    expect(calls[0].headers['authorization']).toBe(`Bearer ${TOKEN}`);

    stubApi({ 'GET /v4/monitors': { status: 401, body: { errors: 'Invalid Team API token.' } } });
    expect(await call({ fn: betterStackAuth.validate, ctx: { auth: TOKEN } })).toEqual({
      valid: false,
      error: expect.stringContaining('Better Stack did not accept the API token'),
    });
  });
});

describe('monitors', () => {
  it('create_monitor sends the filled fields with the alert switches and returns a flat row', async () => {
    const calls = stubApi({ 'POST /v4/monitors': { status: 201, body: { data: MONITOR } } });
    const result = await call({
      fn: createMonitorAction.run,
      ctx: makeContext({
        props: { url: 'https://example.com', monitorType: 'status', name: ' Acme homepage ', email: true, sms: false, call: false, push: true },
      }),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].headers['authorization']).toBe(`Bearer ${TOKEN}`);
    expect(calls[0].body).toEqual({
      url: 'https://example.com',
      monitor_type: 'status',
      pronounceable_name: 'Acme homepage',
      email: true,
      sms: false,
      call: false,
      push: true,
    });
    expect(result).toEqual({
      id: '225493',
      escalation_policy_id: null,
      url: 'https://example.com',
      monitor_type: 'status',
      pronounceable_name: 'Acme homepage',
      paused: false,
      check_frequency: 180,
      request_header_names: 'X-Api-Key',
      expected_status_codes: '200, 201',
      regions: 'us, eu',
      status: 'up',
      metadata: '{"Service":[{"type":"String","value":"Checkout"}]}',
    });
    expect(JSON.stringify(result)).not.toContain('header-secret');
  });

  it('create_monitor turns the check settings into the fields Better Stack expects', async () => {
    const calls = stubApi({ 'POST /v4/monitors': { status: 201, body: { data: MONITOR } } });
    await call({
      fn: createMonitorAction.run,
      ctx: makeContext({
        props: {
          url: 'example.com',
          monitorType: 'tcp',
          checkFrequency: 60,
          requiredKeyword: 'OK',
          expectedStatusCodes: ['200', 204],
          port: 443,
          regions: ['us', 'eu'],
          httpMethod: 'post',
          requestBody: '{"ping":true}',
          requestHeaders: { 'X-Api-Key': 'abc', Accept: 'application/json' },
          verifySsl: 'false',
          followRedirects: 'true',
          confirmationPeriod: 120,
          recoveryPeriod: 0,
          escalationPolicyId: '55',
        },
      }),
    });
    expect(calls[0].body).toEqual({
      url: 'example.com',
      monitor_type: 'tcp',
      check_frequency: 60,
      required_keyword: 'OK',
      expected_status_codes: [200, 204],
      port: '443',
      regions: ['us', 'eu'],
      http_method: 'post',
      request_body: '{"ping":true}',
      request_headers: [
        { name: 'X-Api-Key', value: 'abc' },
        { name: 'Accept', value: 'application/json' },
      ],
      verify_ssl: false,
      follow_redirects: true,
      confirmation_period: 120,
      recovery_period: 0,
      escalation_policy_id: '55',
    });
  });

  it('update_monitor sends only what changed, and refuses an empty change', async () => {
    const calls = stubApi({ 'PATCH /v4/monitors/225493': { body: { data: MONITOR } } });
    await call({
      fn: updateMonitorAction.run,
      ctx: makeContext({ props: { monitorId: '225493', checkFrequency: 300, sms: 'true', email: 'false', regions: [], expectedStatusCodes: [], requestHeaders: {} } }),
    });
    expect(calls[0].body).toEqual({ check_frequency: 300, sms: true, email: false });
    await expect(call({ fn: updateMonitorAction.run, ctx: makeContext({ props: { monitorId: '225493' } }) })).rejects.toThrow('Nothing to change');
    expect(calls).toHaveLength(1);
  });

  it('pause_monitor and resume_monitor switch paused on and off', async () => {
    const calls = stubApi({ 'PATCH /v4/monitors/225493': { body: { data: MONITOR } } });
    const paused = await call({ fn: pauseMonitorAction.run, ctx: makeContext({ props: { monitorId: '225493' } }) });
    await call({ fn: resumeMonitorAction.run, ctx: makeContext({ props: { monitorId: 225493 } }) });
    expect(calls.map((item) => item.body)).toEqual([{ paused: true }, { paused: false }]);
    expect(paused).toMatchObject({ id: '225493', pronounceable_name: 'Acme homepage' });
  });

  it('get_monitor reads one monitor and delete_monitor removes it', async () => {
    const calls = stubApi({ 'GET /v4/monitors/225493': { body: { data: MONITOR } }, 'DELETE /v4/monitors/225493': { status: 204, body: undefined } });
    expect(await call({ fn: getMonitorAction.run, ctx: makeContext({ props: { monitorId: '225493' } }) })).toMatchObject({ id: '225493', status: 'up' });
    expect(await call({ fn: deleteMonitorAction.run, ctx: makeContext({ props: { monitorId: '225493' } }) })).toEqual({ id: '225493', deleted: true });
    expect(calls.map((item) => `${item.method} ${item.path}`)).toEqual(['GET /v4/monitors/225493', 'DELETE /v4/monitors/225493']);
    expect(calls[1].body).toBeUndefined();
  });

  it('find_monitors filters, follows the pages and gives every row the same keys', async () => {
    const calls = stubApi({
      'GET /v4/monitors': (request) =>
        request.query['page'] === '1'
          ? { body: { data: [MONITOR], pagination: { ...LAST_PAGE, next: 'https://incidents.betterstack.com/api/v4/monitors?page=2' } } }
          : { body: { data: [record({ id: '2', type: 'monitor', attributes: { url: 'https://example.org', scenario_name: 'Login' } })], pagination: LAST_PAGE } },
    });
    const result = await call({
      fn: findMonitorsAction.run,
      ctx: makeContext({ props: { url: ' https://example.com ', name: 'Acme homepage', status: 'up', paused: 'false' } }),
    });
    expect(calls.map((item) => item.query)).toEqual([
      { url: 'https://example.com', pronounceable_name: 'Acme homepage', status: 'up', paused: 'false', page: '1', per_page: '100' },
      { url: 'https://example.com', pronounceable_name: 'Acme homepage', status: 'up', paused: 'false', page: '2', per_page: '100' },
    ]);
    const rows = Array.isArray(result) ? result : [];
    expect(rows).toHaveLength(2);
    expect(Object.keys(rows[1]).sort()).toEqual(Object.keys(rows[0]).sort());
    expect(rows[0]).toMatchObject({ id: '225493', scenario_name: null });
    expect(rows[1]).toMatchObject({ id: '2', url: 'https://example.org', scenario_name: 'Login', status: null });
  });

  it('find_monitors stops at Maximum Results without asking for more pages', async () => {
    const calls = stubApi({
      'GET /v4/monitors': { body: { data: [MONITOR, { ...MONITOR, id: '3' }], pagination: { ...LAST_PAGE, next: 'https://incidents.betterstack.com/api/v4/monitors?page=2' } } },
    });
    const result = await call({ fn: findMonitorsAction.run, ctx: makeContext({ props: { limit: 2 } }) });
    expect(calls).toHaveLength(1);
    expect(calls[0].query).toEqual({ page: '1', per_page: '2' });
    expect(result).toHaveLength(2);
  });
});

describe('heartbeats', () => {
  it('create_heartbeat sends the schedule and returns the URL to request', async () => {
    const calls = stubApi({
      'POST /v4/heartbeats': {
        status: 201,
        body: { data: record({ id: '12', type: 'heartbeat', attributes: { name: 'Nightly backup', url: 'https://uptime.betterstack.com/api/v1/heartbeat/abc', period: 86400, grace: 300, status: 'pending' } }) },
      },
    });
    const result = await call({
      fn: createHeartbeatAction.run,
      ctx: makeContext({ props: { name: 'Nightly backup', period: 86400, grace: 300, email: true, sms: false, call: false, push: false } }),
    });
    expect(calls[0].body).toEqual({ name: 'Nightly backup', period: 86400, grace: 300, email: true, sms: false, call: false, push: false });
    expect(result).toEqual({ id: '12', name: 'Nightly backup', url: 'https://uptime.betterstack.com/api/v1/heartbeat/abc', period: 86400, grace: 300, status: 'pending' });
  });

  it('find_heartbeats filters by name and status', async () => {
    const calls = stubApi({ 'GET /v4/heartbeats': { body: { data: [], pagination: LAST_PAGE } } });
    expect(await call({ fn: findHeartbeatsAction.run, ctx: makeContext({ props: { name: 'backup', status: 'down' } }) })).toEqual([]);
    expect(calls[0].query).toEqual({ name: 'backup', status: 'down', page: '1', per_page: '100' });
  });
});

describe('incidents', () => {
  it('create_incident sends the summary, the requester and the alert switches, and returns a flat incident', async () => {
    const calls = stubApi({ 'POST /v8/incidents': { status: 201, body: { data: INCIDENT } } });
    const result = await call({
      fn: createIncidentAction.run,
      ctx: makeContext({
        props: { summary: 'Checkout returns errors', requesterEmail: 'jane@example.com', name: 'Checkout', description: ' ', email: true, sms: false, call: true, push: false, escalationPolicyId: '55' },
      }),
    });
    expect(calls[0].body).toEqual({
      summary: 'Checkout returns errors',
      requester_email: 'jane@example.com',
      name: 'Checkout',
      email: true,
      sms: false,
      call: true,
      push: false,
      escalation_policy_id: '55',
    });
    expect(result).toEqual(FLAT_INCIDENT);
  });

  it('acknowledge_incident and resolve_incident credit the given person, or nobody', async () => {
    const calls = stubApi({ 'POST /v8/incidents/987/acknowledge': { body: { data: INCIDENT } }, 'POST /v8/incidents/987/resolve': { body: { data: INCIDENT } } });
    const result = await call({ fn: acknowledgeIncidentAction.run, ctx: makeContext({ props: { incidentId: '987', by: 'jane@example.com' } }) });
    await call({ fn: resolveIncidentAction.run, ctx: makeContext({ props: { incidentId: 987, by: 'Automation' } }) });
    await call({ fn: resolveIncidentAction.run, ctx: makeContext({ props: { incidentId: '987' } }) });
    expect(calls.map((item) => [item.path, item.body])).toEqual([
      ['/v8/incidents/987/acknowledge', { acknowledged_by: 'jane@example.com' }],
      ['/v8/incidents/987/resolve', { resolved_by: 'Automation' }],
      ['/v8/incidents/987/resolve', {}],
    ]);
    expect(result).toEqual(FLAT_INCIDENT);
  });

  it.each([
    [{ errors: 'Incident was already acknowledged.' }, 'Better Stack refused the request: Incident was already acknowledged.'],
    [{}, 'Better Stack could not do that because the incident is already in that state, or is not confirmed yet.'],
  ])('acknowledge_incident explains a 409 with %j', async (body, message) => {
    stubApi({ 'POST /v8/incidents/987/acknowledge': { status: 409, body } });
    await expect(call({ fn: acknowledgeIncidentAction.run, ctx: makeContext({ props: { incidentId: '987' } }) })).rejects.toThrow(message);
  });

  it('get_incident reads one incident', async () => {
    const calls = stubApi({ 'GET /v8/incidents/987': { body: { data: INCIDENT, included: [MONITOR] } } });
    expect(await call({ fn: getIncidentAction.run, ctx: makeContext({ props: { incidentId: ' 987 ' } }) })).toEqual(FLAT_INCIDENT);
    expect(calls[0].path).toBe('/v8/incidents/987');
  });

  it('find_incidents sends days, filters and newest first, in pages of at most 50', async () => {
    const calls = stubApi({ 'GET /v8/incidents': { body: { data: [INCIDENT], pagination: LAST_PAGE } } });
    const result = await call({
      fn: findIncidentsAction.run,
      ctx: makeContext({ props: { from: '2026-11-01T08:30:00.000Z', to: '2026-11-30T23:00:00.000Z', monitorId: '225493', resolved: 'false', acknowledged: 'true' } }),
    });
    expect(calls[0].query).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      monitor_id: '225493',
      resolved: 'false',
      acknowledged: 'true',
      sort: '-started_at',
      page: '1',
      per_page: '50',
    });
    expect(result).toEqual([FLAT_INCIDENT]);
  });

  it('find_incidents refuses an end day without a start day before calling Better Stack', async () => {
    const calls = stubApi({});
    await expect(call({ fn: findIncidentsAction.run, ctx: makeContext({ props: { to: '2026-11-30T23:00:00.000Z' } }) })).rejects.toThrow('Started From is required');
    expect(calls).toHaveLength(0);
  });
});

describe('errors from Better Stack', () => {
  it.each([
    [{ status: 401, body: { errors: 'Invalid Team API token.' } }, 'Better Stack did not accept the API token'],
    [{ status: 403, body: { errors: 'This API token is read-only and cannot be used for write operations.' } }, 'Better Stack refused the request: This API token is read-only and cannot be used for write operations.'],
    [{ status: 403, body: undefined }, 'The API token may be read-only, your role may not allow this, or your plan may not include this feature.'],
    [{ status: 404, body: undefined }, 'Better Stack could not find that'],
    [{ status: 422, body: { errors: { url: ["can't be blank", 'is invalid'], base: ['Monitor limit reached'] } } }, "Better Stack refused the request: url can't be blank. url is invalid. Monitor limit reached."],
    [
      { status: 422, body: { errors: 'Please upgrade your account before using these attributes', unauthorized_attributes: { sms: "Your plan doesn't include SMS alerts. Upgrade your plan to use them." } } },
      "Better Stack refused the request: Please upgrade your account before using these attributes. Your plan doesn't include SMS alerts. Upgrade your plan to use them.",
    ],
    [{ status: 422, body: undefined }, 'use a team-based token'],
    [{ status: 429, body: undefined }, 'Try again in a minute.'],
    [{ status: 500, body: 'oops' }, 'Better Stack answered with HTTP 500.'],
  ])('explains %j', async (reply, message) => {
    stubApi({ 'POST /v4/monitors': reply });
    const failure = call({ fn: createMonitorAction.run, ctx: makeContext({ props: { url: 'https://example.com', monitorType: 'status' } }) });
    await expect(failure).rejects.toThrow(message);
    await expect(failure).rejects.not.toThrow(TOKEN);
  });
});

describe('dropdowns', () => {
  const monitors = getMonitorAction.props.monitorId.options;
  const policies = createIncidentAction.props.escalationPolicyId.options;

  it('lists monitors by name and URL', async () => {
    const calls = stubApi({
      'GET /v4/monitors': {
        body: { data: [MONITOR, record({ id: '2', type: 'monitor', attributes: { url: 'example.org', pronounceable_name: 'example.org' } }), record({ id: '3', type: 'monitor', attributes: {} })], pagination: LAST_PAGE },
      },
    });
    expect(await call({ fn: monitors, ctx: { auth: { secret_text: TOKEN } } })).toEqual({
      disabled: false,
      options: [
        { label: 'Acme homepage (https://example.com)', value: '225493' },
        { label: 'example.org', value: '2' },
        { label: '3', value: '3' },
      ],
    });
    expect(calls[0].query).toEqual({ page: '1', per_page: '250' });
  });

  it('lists escalation policies by name only', async () => {
    stubApi({
      'GET /v5/escalation-policies': { body: { data: [record({ id: '55', type: 'escalation_policy', attributes: { name: 'Standard', incident_token: 'policy-secret' } })], pagination: LAST_PAGE } },
    });
    expect(await call({ fn: policies, ctx: { auth: { secret_text: TOKEN } } })).toEqual({ disabled: false, options: [{ label: 'Standard', value: '55' }] });
  });

  it('says what is missing instead of failing', async () => {
    expect(await call({ fn: monitors, ctx: {} })).toEqual({ options: [], disabled: true, placeholder: 'Please connect your account first' });

    stubApi({ 'GET /v4/monitors': { body: { data: [], pagination: LAST_PAGE } } });
    expect(await call({ fn: monitors, ctx: { auth: { secret_text: TOKEN } } })).toEqual({
      options: [],
      disabled: false,
      placeholder: 'No monitors found. Create one in Better Stack first.',
    });

    stubApi({ 'GET /v4/monitors': { status: 401, body: {} } });
    expect(await call({ fn: monitors, ctx: { auth: { secret_text: TOKEN } } })).toMatchObject({
      options: [],
      disabled: true,
      placeholder: expect.stringContaining('Better Stack did not accept the API token'),
    });
  });
});

describe('triggers', () => {
  const HOOK = { status: 201, body: { data: record({ id: '16', type: 'outgoing_webhook', attributes: { name: 'Activepieces: New Incident', url: 'https://flows.example.com/hook/1' } }) } };
  const trigger = (name: string) => betterStackTriggers.find((item) => item.name === name);

  async function enabled(name: string) {
    const calls = stubApi({ 'POST /v3/outgoing-webhook-integrations': HOOK, 'DELETE /v3/outgoing-webhook-integrations/16': { status: 204, body: undefined } });
    const store = makeStore();
    await call({ fn: trigger(name)?.onEnable, ctx: makeContext({ extra: { store, webhookUrl: 'https://flows.example.com/hook/1' } }) });
    return { calls, store };
  }

  function run({ name, body }: { name: string; body: unknown }) {
    return call({ fn: trigger(name)?.run, ctx: makeContext({ extra: { payload: { body, headers: {}, queryParams: {} } } }) });
  }

  it('registers an incident webhook with only its own event on, and keeps its ID', async () => {
    const { calls, store } = await enabled('incident_resolved');
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({
      url: 'https://flows.example.com/hook/1',
      name: 'Activepieces: Incident Resolved',
      trigger_type: 'incident_change',
      on_incident_started: false,
      on_incident_acknowledged: false,
      on_incident_resolved: true,
      on_incident_reopened: false,
      on_incident_comment: false,
    });
    expect(store.data.get('better_stack_webhook')).toEqual({ id: '16' });
  });

  it('registers a monitor webhook for monitor changes', async () => {
    const { calls } = await enabled('monitor_changed');
    expect(calls[0].body).toEqual({ url: 'https://flows.example.com/hook/1', name: 'Activepieces: Monitor Changed', trigger_type: 'monitor_change' });
  });

  it('replaces a webhook left over from an earlier run', async () => {
    const calls = stubApi({ 'POST /v3/outgoing-webhook-integrations': HOOK, 'DELETE /v3/outgoing-webhook-integrations/9': { status: 204, body: undefined } });
    const store = makeStore();
    store.data.set('better_stack_webhook', { id: '9' });
    await call({ fn: trigger('new_incident')?.onEnable, ctx: makeContext({ extra: { store, webhookUrl: 'https://flows.example.com/hook/1' } }) });
    expect(calls.map((item) => `${item.method} ${item.path}`)).toEqual(['DELETE /v3/outgoing-webhook-integrations/9', 'POST /v3/outgoing-webhook-integrations']);
    expect(store.data.get('better_stack_webhook')).toEqual({ id: '16' });
  });

  it('passes on why Better Stack refused the webhook', async () => {
    stubApi({ 'POST /v3/outgoing-webhook-integrations': { status: 403, body: { errors: 'Your plan does not include outgoing webhooks.' } } });
    const store = makeStore();
    await expect(
      call({ fn: trigger('new_incident')?.onEnable, ctx: makeContext({ extra: { store, webhookUrl: 'https://flows.example.com/hook/1' } }) })
    ).rejects.toThrow('Better Stack refused the request: Your plan does not include outgoing webhooks.');
    expect(store.data.size).toBe(0);
  });

  it('returns the incident of a delivery as flat fields', async () => {
    expect(await run({ name: 'incident_acknowledged', body: { data: INCIDENT, event: 'acknowledged' } })).toEqual([{ event: 'acknowledged', ...FLAT_INCIDENT }]);
  });

  it('adds the comment to a comment delivery', async () => {
    const comment = { id: '4321', attributes: { content: 'Rolling back.', created_at: '2026-11-02T17:45:00.000Z', updated_at: '2026-11-02T17:45:00.000Z', user_id: 42, user_email: 'jane@example.com' } };
    expect(await run({ name: 'new_incident_comment', body: { data: INCIDENT, event: 'comment', comment } })).toEqual([
      {
        event: 'comment',
        ...FLAT_INCIDENT,
        comment_id: '4321',
        comment_content: 'Rolling back.',
        comment_created_at: '2026-11-02T17:45:00.000Z',
        comment_updated_at: '2026-11-02T17:45:00.000Z',
        comment_user_id: 42,
        comment_user_email: 'jane@example.com',
      },
    ]);
    expect(await run({ name: 'new_incident_comment', body: { data: INCIDENT, event: 'comment' } })).toEqual([
      expect.objectContaining({ comment_id: null, comment_content: null, comment_user_email: null }),
    ]);
  });

  it('returns a changed monitor with what happened to it', async () => {
    expect(await run({ name: 'monitor_changed', body: { data: MONITOR, event: 'paused' } })).toEqual([
      expect.objectContaining({ event: 'paused', id: '225493', pronounceable_name: 'Acme homepage', request_header_names: 'X-Api-Key' }),
    ]);
  });

  it.each([
    ['no body', undefined],
    ['text', 'ping'],
    ['a body without data', { event: 'started' }],
  ])('ignores a delivery with %s', async (_, body) => {
    expect(await run({ name: 'new_incident', body })).toEqual([]);
  });

  it('removes the webhook when disabled, also when Better Stack no longer has it', async () => {
    const { calls, store } = await enabled('new_incident');
    await call({ fn: trigger('new_incident')?.onDisable, ctx: makeContext({ extra: { store } }) });
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: '/v3/outgoing-webhook-integrations/16' });
    expect(store.data.size).toBe(0);

    store.data.set('better_stack_webhook', { id: '17' });
    stubApi({ 'DELETE /v3/outgoing-webhook-integrations/17': { status: 404, body: undefined } });
    await call({ fn: trigger('new_incident')?.onDisable, ctx: makeContext({ extra: { store } }) });
    expect(store.data.size).toBe(0);
  });

  it('keeps the webhook ID when Better Stack fails to remove it', async () => {
    const { store } = await enabled('new_incident');
    stubApi({ 'DELETE /v3/outgoing-webhook-integrations/16': { status: 500, body: undefined } });
    await expect(call({ fn: trigger('new_incident')?.onDisable, ctx: makeContext({ extra: { store } }) })).rejects.toThrow('Better Stack answered with HTTP 500.');
    expect(store.data.get('better_stack_webhook')).toEqual({ id: '16' });
  });

  it('tests with recent incidents in the shape of a delivery, or with the sample when there are none', async () => {
    const calls = stubApi({ 'GET /v8/incidents': { body: { data: [INCIDENT], pagination: LAST_PAGE } } });
    expect(await call({ fn: trigger('incident_acknowledged')?.test, ctx: makeContext({}) })).toEqual([{ event: 'acknowledged', ...FLAT_INCIDENT }]);
    expect(calls[0].query).toEqual({ sort: '-started_at', acknowledged: 'true', page: '1', per_page: '5' });

    stubApi({ 'GET /v8/incidents': { body: { data: [], pagination: LAST_PAGE } } });
    expect(await call({ fn: trigger('new_incident')?.test, ctx: makeContext({}) })).toEqual([trigger('new_incident')?.sampleData]);
  });

  it('tests the triggers Better Stack cannot list with their sample', async () => {
    const calls = stubApi({});
    expect(await call({ fn: trigger('new_incident_comment')?.test, ctx: makeContext({}) })).toEqual([trigger('new_incident_comment')?.sampleData]);
    expect(trigger('new_incident_comment')?.sampleData).toMatchObject({ event: 'comment', comment_content: 'Rolling back the last deploy.', acknowledged_by_name: 'Jane Doe' });
    expect(calls).toHaveLength(0);
  });
});
