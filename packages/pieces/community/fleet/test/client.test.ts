import { HttpError, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FleetApiError, fleetClient } from '../src/lib/common/client';
import { fleetLock } from '../src/lib/actions/lock-host';
import { fleetPolicies } from '../src/lib/actions/list-policies';
import { fleetRunScript } from '../src/lib/actions/run-script';
import { fleetCustomApiCallInternals } from '../src/lib/actions/custom-api-call';
import { fleetHostDetails } from '../src/lib/actions/get-host';
import { fleetHosts } from '../src/lib/actions/list-hosts';
import { fleetSoftware } from '../src/lib/actions/list-software';
import { fleetActivities } from '../src/lib/actions/list-activities';
import { fleetScripts } from '../src/lib/actions/get-script-result';
import { fleetUnlock } from '../src/lib/actions/unlock-host';
import { fleetActivity } from '../src/lib/common/activity';
import { newActivityWebhook } from '../src/lib/triggers/new-activity-webhook';
import { fleetProps } from '../src/lib/common/props';

const auth = { serverUrl: 'https://fleet.example.com', apiToken: 'tok' };

function ok({ body, status = 200 }: { body: unknown; status?: number }) {
  return { status, headers: {}, body };
}

describe('normaliseServerUrl', () => {
  it.each([
    ['https://fleet.example.com', 'https://fleet.example.com'],
    [' https://fleet.example.com/ ', 'https://fleet.example.com'],
    ['https://fleet.example.com/api/v1/fleet/', 'https://fleet.example.com'],
    ['https://fleet.example.com/api', 'https://fleet.example.com'],
    ['https://example.com/fleet/api/v1', 'https://example.com/fleet'],
    ['https://fleet.example.com/?tab=hosts#top', 'https://fleet.example.com'],
  ])('%s -> %s', (input, expected) => {
    expect(fleetClient.normaliseServerUrl(input)).toBe(expected);
  });
});

describe('parseMajorVersion', () => {
  it('parses versions and defaults to 5', () => {
    expect(fleetClient.parseMajorVersion({ version: '4.62.1' })).toBe(4);
    expect(fleetClient.parseMajorVersion({ version: 'v5.0.0' })).toBe(5);
    expect(fleetClient.parseMajorVersion({ version: '0.0.0-dev' })).toBe(5);
    expect(fleetClient.parseMajorVersion({})).toBe(5);
  });
});

describe('request', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends bearer auth to the normalised base without following redirects', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: { user: {} } }));
    await fleetClient.request({ auth: { ...auth, serverUrl: 'https://fleet.example.com/api/v1/fleet' }, method: HttpMethod.GET, path: '/me', queryParams: { a: 1, b: undefined, c: '' } });
    const req = spy.mock.calls[0][0];
    expect(req.url).toBe('https://fleet.example.com/api/v1/fleet/me');
    expect(req.headers).toEqual({ Authorization: 'Bearer tok', Accept: 'application/json' });
    expect(req.followRedirects).toBe(false);
    expect(req.queryParams).toEqual({ a: '1' });
  });

  it('refuses redirects', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: '', status: 302 }));
    await expect(fleetClient.request({ auth, method: HttpMethod.GET, path: '/me' })).rejects.toThrow(/redirect/);
  });

  it('maps HttpError to FleetApiError with responseBody', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 403, responseBody: { message: 'forbidden', errors: [{ name: 'base', reason: 'Requires Fleet Premium license' }] } }));
    const error = await fleetClient.request({ auth, method: HttpMethod.GET, path: '/x' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FleetApiError);
    expect(error).toMatchObject({ status: 403, message: expect.stringContaining('Requires Fleet Premium license') });
    expect(error).not.toHaveProperty('body');
  });

  it('validate returns friendly errors', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 401, responseBody: {} }));
    expect(await fleetClient.validateConnection(auth)).toMatchObject({ valid: false, error: expect.stringContaining('rejected the API token') });
    expect(await fleetClient.validateConnection({ serverUrl: 'ftp://x', apiToken: 't' })).toMatchObject({ valid: false });
  });
});

describe('lock version branching', () => {
  afterEach(() => vi.restoreAllMocks());

  it('uses the Fleet 5 path and returns the PIN', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.1.0' } });
      return ok({ body: { unlock_pin: '123456', device_status: 'unlocked', pending_action: 'lock' } });
    });
    const result = await fleetLock.lockHost({ auth, host: 'id:7', viewPin: true });
    expect(spy.mock.calls[1][0].url).toBe('https://fleet.example.com/api/v1/fleet/hosts/7/lock');
    expect(spy.mock.calls[1][0].queryParams).toEqual({ view_pin: 'true' });
    expect(result).toEqual({ host_id: 7, device_status: 'unlocked', pending_action: 'lock', unlock_pin: '123456' });
  });

  it('falls back to the Fleet 4 MDM path and synthesises output on 204', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '4.60.0' } });
      if (req.url.includes('/hosts/identifier/')) return ok({ body: { host: { id: 9 } } });
      return ok({ body: '', status: 204 });
    });
    const result = await fleetLock.lockHost({ auth, host: 'C02XYZ', viewPin: false });
    expect(spy.mock.calls[1][0].url).toBe('https://fleet.example.com/api/v1/fleet/hosts/identifier/C02XYZ');
    expect(spy.mock.calls[2][0].url).toBe('https://fleet.example.com/api/v1/fleet/mdm/hosts/9/lock');
    expect(result).toEqual({ host_id: 9, device_status: null, pending_action: 'lock', unlock_pin: null });
  });

  it('picks the policies path per version', () => {
    expect(fleetPolicies.policyRequest({ majorVersion: 5, fleetId: 2 })).toEqual({ path: '/policies', query: { fleet_id: 2 } });
    expect(fleetPolicies.policyRequest({ majorVersion: 4, fleetId: undefined }).path).toBe('/global/policies');
    expect(fleetPolicies.policyRequest({ majorVersion: 4, fleetId: 3 }).path).toBe('/teams/3/policies');
  });
});

describe('run script', () => {
  afterEach(() => vi.restoreAllMocks());

  it('validates inputs', () => {
    expect(() => fleetRunScript.validateInput({ scriptId: undefined, scriptContents: undefined, mode: 'async', timeoutSeconds: undefined })).toThrow(/exactly one/);
    expect(() => fleetRunScript.validateInput({ scriptId: 1, scriptContents: 'echo', mode: 'async', timeoutSeconds: undefined })).toThrow(/exactly one/);
    expect(() => fleetRunScript.validateInput({ scriptSource: 'other', scriptId: 1, scriptContents: undefined, mode: 'async', timeoutSeconds: undefined })).toThrow(/"saved" or "contents"/);
    expect(() => fleetRunScript.validateInput({ scriptId: undefined, scriptContents: 'x'.repeat(10000), mode: 'async', timeoutSeconds: undefined })).toThrow(/under 10000/);
    expect(() => fleetRunScript.validateInput({ scriptId: 1, scriptContents: undefined, mode: 'wait', timeoutSeconds: 121 })).toThrow(/between 1 and 120/);
    expect(fleetRunScript.validateInput({ scriptId: 1, scriptContents: undefined, mode: 'async', timeoutSeconds: 301 }).timeoutSeconds).toBe(60);
  });

  it('uses only the field that matches Script Source, so a value left in the hidden tab is ignored', () => {
    expect(fleetRunScript.validateInput({ scriptSource: 'saved', scriptId: 3, scriptContents: 'echo leftover', mode: 'async', timeoutSeconds: undefined })).toMatchObject({ scriptId: 3, scriptContents: undefined });
    expect(fleetRunScript.validateInput({ scriptSource: 'contents', scriptId: 3, scriptContents: 'echo hi', mode: 'async', timeoutSeconds: undefined })).toMatchObject({ scriptId: undefined, scriptContents: 'echo hi' });
    expect(fleetRunScript.validateInput({ scriptSource: 'contents', scriptId: 3, scriptContents: 'x'.repeat(20), mode: 'async', timeoutSeconds: undefined }).scriptId).toBeUndefined();
    expect(fleetRunScript.validateInput({ scriptSource: 'saved', scriptId: 3, scriptContents: 'x'.repeat(20000), mode: 'async', timeoutSeconds: undefined }).scriptId).toBe(3);
    expect(() => fleetRunScript.validateInput({ scriptSource: 'saved', scriptId: undefined, scriptContents: 'echo hi', mode: 'async', timeoutSeconds: undefined })).toThrow(/pick a script under Saved Script/);
    expect(() => fleetRunScript.validateInput({ scriptSource: 'contents', scriptId: 3, scriptContents: '  ', mode: 'async', timeoutSeconds: undefined })).toThrow(/fill in Script Contents/);
    expect(fleetRunScript.validateInput({ scriptId: undefined, scriptContents: 'echo hi', mode: 'async', timeoutSeconds: undefined }).scriptContents).toBe('echo hi');
  });

  it('has no Script tabs, only the Script Source cards, and each field names its Script Source', async () => {
    const { runScriptAction } = await import('../src/lib/actions/run-script');
    expect(runScriptAction.propertyGroups).toBeUndefined();
    expect(runScriptAction.props['script_source']).toMatchObject({ required: true, display: 'cards' });
    expect(runScriptAction.props['script_id'].description).toMatch(/Script Source is Saved script/);
    expect(runScriptAction.props['script_contents'].description).toMatch(/Script Source is Script contents/);
    expect(Object.keys(runScriptAction.props)).toEqual(['host', 'script_source', 'script_id', 'script_contents', 'mode', 'timeout_seconds']);
  });

  it('waits until the result is complete, with redacted body', async () => {
    let polls = 0;
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/scripts/run')) return ok({ body: { host_id: 1, execution_id: 'abc' }, status: 202 });
      polls++;
      return ok({ body: polls < 2 ? { exit_code: null, execution_id: 'abc' } : { exit_code: 0, output: 'hi', execution_id: 'abc', host_id: 1, runtime: 1 } });
    });
    let clock = 0;
    const result = await fleetRunScript.runScript({ auth, hostId: 1, scriptId: undefined, scriptContents: 'echo hi', mode: 'wait', timeoutSeconds: 60, now: () => clock, wait: async (ms) => { clock += ms; } });
    expect(spy.mock.calls[0][0].body).toEqual({ host_id: 1, script_contents: 'echo hi' });
    expect(spy.mock.calls[0][0].redactBodyInErrors).toBe(true);
    expect(result).toMatchObject({ status: 'completed', exit_code: 0, output: 'hi' });
  });
});

describe('piece definition', () => {
  it('loads with every action and trigger', async () => {
    const { fleet } = await import('../src/index');
    expect(Object.keys(fleet.actions())).toHaveLength(12);
    expect(Object.keys(fleet.actions())).not.toContain('search_hosts');
    expect(fleet.getAction('list_hosts')?.displayName).toBe('List or Search Hosts');
    expect(Object.keys(fleet.triggers())).toEqual(['new_activity', 'new_activity_webhook', 'policy_failing_host']);
  });
});

describe('QA: edge cases', () => {
  afterEach(() => vi.restoreAllMocks());
  const a = { serverUrl: ' https://fleet.example.com/api/v1/fleet/ ', apiToken: ' t ' };

  it('trailing /api/v1/fleet is normalised in request URL', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
    await fleetClient.request({ auth: a, method: HttpMethod.GET, path: '/me' });
    expect(spy.mock.calls[0][0].url).toBe('https://fleet.example.com/api/v1/fleet/me');
    expect(spy.mock.calls[0][0].headers).toMatchObject({ Authorization: 'Bearer t' });
  });

  it.each([402, 403])('maps %i to a Premium/role message with responseBody', async (status) => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status, responseBody: { message: 'Requires Fleet Premium license' } }));
    const err: unknown = await fleetClient.request({ auth: a, method: HttpMethod.GET, path: '/x' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FleetApiError);
    expect(err).toMatchObject({ message: expect.stringContaining('Fleet Premium'), responseBody: { message: 'Requires Fleet Premium license' } });
    expect(err).not.toHaveProperty('body');
  });

  it('validate rejects bad schemes and userinfo without network', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    expect(await fleetClient.validateConnection({ serverUrl: 'ftp://x', apiToken: 't' })).toMatchObject({ valid: false });
    expect(await fleetClient.validateConnection({ serverUrl: 'https://u:p@x.com', apiToken: 't' })).toMatchObject({ valid: false });
    expect(await fleetClient.validateConnection({ serverUrl: '', apiToken: 't' })).toMatchObject({ valid: false });
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    'https://evil.example.com/api/v1/fleet/hosts',
    'https://fleet.example.com/other/path',
    'https://fleet.example.com/api/v1/fleetx/hosts',
    'https://u@fleet.example.com/api/v1/fleet/hosts',
    '/hosts/../../admin',
  ])('custom API call URL refuses %s', (url) => {
    expect(() => fleetClient.resolveCustomUrl({ auth, value: { url } })).toThrow();
  });

  it.each([
    ['/hosts', 'https://fleet.example.com/api/v1/fleet/hosts'],
    ['hosts?per_page=1', 'https://fleet.example.com/api/v1/fleet/hosts?per_page=1'],
    ['https://fleet.example.com/api/v1/fleet/me', 'https://fleet.example.com/api/v1/fleet/me'],
  ])('custom API call URL resolves %s', (url, expected) => {
    expect(fleetClient.resolveCustomUrl({ auth: a, value: { url } })).toBe(expected);
  });
});

describe('bug hunt fixes', () => {
  afterEach(() => vi.restoreAllMocks());

  it('Fleet 4: a numeric value is looked up as an identifier first', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/hosts/identifier/12345')) return ok({ body: { host: { id: 3 } } });
      return ok({ body: {} });
    });
    expect(await fleetClient.resolveHostId({ auth, host: '12345', majorVersion: 4 })).toBe(3);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('Fleet 4: a numeric value that matches no identifier gives a clear not-found error', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 404, responseBody: {} }));
    await expect(fleetClient.resolveHostId({ auth, host: '42', majorVersion: 4 })).rejects.toThrow(/id:42/);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('Fleet 5: looks the value up and uses the returned ID', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: { host: { id: 9 } } }));
    expect(await fleetClient.resolveHostId({ auth, host: '0042', majorVersion: 5 })).toBe(9);
    expect(spy.mock.calls[0][0].url).toBe('https://fleet.example.com/api/v1/fleet/hosts/0042');
  });

  it('id: prefix forces a host ID without a lookup, and unsafe IDs are rejected', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    expect(await fleetClient.resolveHostId({ auth, host: 'id:15', majorVersion: 5 })).toBe(15);
    expect(spy).not.toHaveBeenCalled();
    await expect(fleetClient.resolveHostId({ auth, host: 'id:99999999999999999999', majorVersion: 5 })).rejects.toThrow(/too large/);
  });

  it('get host uses the same lookup', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '4.60.0' } });
      return ok({ body: { host: { id: 5, hostname: 'mac' } } });
    });
    const result = await fleetHostDetails.getHost({ auth, host: 'C02XYZ', excludeSoftware: true });
    expect(result.id).toBe(5);
  });

  it('lock falls back to the Fleet 4 path when the Fleet 5 path is missing', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: 'main' } });
      if (req.url === 'https://fleet.example.com/api/v1/fleet/hosts/7/lock') throw new HttpError({}, { status: 404, responseBody: {} });
      return ok({ body: '', status: 204 });
    });
    const result = await fleetLock.lockHost({ auth, host: 'id:7', viewPin: false });
    expect(spy.mock.calls[2][0].url).toBe('https://fleet.example.com/api/v1/fleet/mdm/hosts/7/lock');
    expect(result.host_id).toBe(7);
  });

  it('drops error entries that have a name but no reason', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 422, responseBody: { message: 'Validation failed', errors: [{ name: 'host_id', reason: '' }] } }));
    const error: unknown = await fleetClient.request({ auth, method: HttpMethod.GET, path: '/x' }).catch((e: unknown) => e);
    expect(error).toMatchObject({ message: expect.not.stringContaining('host_id:') });
  });

  it('saved script dropdown reports when the list is cut', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: { scripts: [{ id: 1, name: 'a' }], meta: { has_next_results: true } } }));
    const result = await fleetRunScript.listScriptOptions(auth);
    expect(result.truncated).toBe(true);
  });

  it('custom API call parses JSON text bodies and numeric-string timeouts', () => {
    expect(fleetCustomApiCallInternals.bodyOf({ body: { data: '{"a":1}' }, bodyType: 'json' })).toEqual({ a: 1 });
    expect(() => fleetCustomApiCallInternals.bodyOf({ body: { data: '{bad' }, bodyType: 'json' })).toThrow(/not valid JSON/);
    expect(fleetCustomApiCallInternals.bodyOf({ body: { data: 5 }, bodyType: 'raw' })).toBe('5');
    expect(fleetCustomApiCallInternals.timeoutOf({ value: '120' })).toBe(120000);
    expect(fleetCustomApiCallInternals.timeoutOf({ value: 'x' })).toBe(60000);
  });

  it('list hosts sets has_more only when more hosts exist than the limit', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      const p = Number(req.queryParams?.['page']);
      const perPage = Number(req.queryParams?.['per_page']);
      const ids = Array.from({ length: perPage }, (_, i) => p * perPage + i + 1).filter((id) => id <= 5);
      return ok({ body: { hosts: ids.map((id) => ({ id })) } });
    });
    expect(await fleetHosts.listHosts({ auth, limit: 5, query: {} })).toMatchObject({ count: 5, has_more: false });
    expect(await fleetHosts.listHosts({ auth, limit: 3, query: {} })).toMatchObject({ count: 3, has_more: true });
    expect(spy).toHaveBeenCalled();
  });

  it('list software pages until the limit and reports has_more from meta', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      const p = Number(req.queryParams?.['page']);
      return ok({ body: { software_titles: [{ id: p * 2 + 1 }, { id: p * 2 + 2 }], meta: { has_next_results: p < 2 } } });
    });
    const result = await fleetSoftware.listSoftware({ auth, limit: 2, query: undefined });
    expect(result).toMatchObject({ count: 2, has_more: true });
  });

  it('list activities filters by type and reports has_more', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: { activities: [{ id: 3, type: 'ran_script' }, { id: 2, type: 'locked_host' }, { id: 1, type: 'ran_script' }], meta: { has_next_results: false } } }));
    const result = await fleetActivities.listActivities({ auth, limit: 1, filter: new Set(['ran_script']), query: undefined, start: undefined, end: undefined });
    expect(result).toMatchObject({ count: 1, has_more: true });
    expect(result.activities[0].id).toBe(3);
  });

  it('Fleet 5 lock returning 402 shows the piece message, also for a foreign HttpError copy', async () => {
    const foreign = Object.assign(new Error('{"response":{"status":402}}'), { response: { status: 402, body: { message: 'Requires Fleet Premium license' } } });
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.0.0' } });
      throw foreign;
    });
    const error: unknown = await fleetLock.lockHost({ auth, host: 'id:7', viewPin: false }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FleetApiError);
    expect(error).toMatchObject({ status: 402, message: expect.stringContaining('This feature requires Fleet Premium.') });
  });

  it('list policies pages while pages come back full and filters platform across pages', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.0.0' } });
      const p = Number(req.queryParams?.['page']);
      const size = p === 0 ? 100 : 3;
      return ok({ body: { policies: Array.from({ length: size }, (_, i) => ({ id: p * 100 + i + 1, platform: i % 2 === 0 ? 'darwin' : 'windows' })) } });
    });
    const result = await fleetPolicies.listPolicies({ auth, fleetId: undefined, platform: 'windows' });
    expect(spy).toHaveBeenCalledTimes(3);
    expect(spy.mock.calls[1][0].queryParams).toMatchObject({ page: '0', per_page: '100' });
    expect(result.count).toBe(51);
    expect(result.has_more).toBe(false);
  });

  it('list policies falls back to Fleet 4 once and keeps that path for later pages', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: 'main' } });
      if (req.url.endsWith('/fleet/policies')) throw new HttpError({}, { status: 404, responseBody: {} });
      const p = Number(req.queryParams?.['page']);
      return ok({ body: { policies: Array.from({ length: p === 0 ? 100 : 1 }, (_, i) => ({ id: p * 100 + i })) } });
    });
    const result = await fleetPolicies.listPolicies({ auth, fleetId: undefined, platform: undefined });
    expect(result.count).toBe(101);
    expect(spy.mock.calls.map((c) => c[0].url.replace('https://fleet.example.com/api/v1/fleet', ''))).toEqual(['/version', '/policies', '/global/policies', '/global/policies']);
  });

  it('Fleet 5 host lookup never calls the removed identifier endpoint', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 404, responseBody: {} }));
    await expect(fleetClient.resolveHostId({ auth, host: 'C02XYZ', majorVersion: 5 })).rejects.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].url).toBe('https://fleet.example.com/api/v1/fleet/hosts/C02XYZ');
  });

  it('get script result maps status', () => {
    expect(fleetScripts.mapScriptResult({ raw: { host_timeout: true, exit_code: null }, executionId: 'e' }).status).toBe('timed_out');
    expect(fleetScripts.mapScriptResult({ raw: { exit_code: null }, executionId: 'e' }).status).toBe('pending');
    expect(fleetScripts.mapScriptResult({ raw: { exit_code: 1 }, executionId: 'e' })).toMatchObject({ status: 'completed', exit_code: 1, execution_id: 'e' });
  });

  it('wait mode: a failing status poll reports the execution ID', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/scripts/run')) return ok({ body: { host_id: 1, execution_id: 'abc' }, status: 202 });
      throw new HttpError({}, { status: 500, responseBody: {} });
    });
    let clock = 0;
    const run = fleetRunScript.runScript({ auth, hostId: 1, scriptId: 3, scriptContents: undefined, mode: 'wait', timeoutSeconds: 60, now: () => clock, wait: async (ms) => { clock += ms; } });
    await expect(run).rejects.toThrow(/queued as abc.*Get Script Result/);
  });

  it('unlock uses the Fleet 5 path, falls back to Fleet 4 on 404, and maps lock conflicts', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.0.0' } });
      if (req.url === 'https://fleet.example.com/api/v1/fleet/hosts/7/unlock') throw new HttpError({}, { status: 404, responseBody: {} });
      return ok({ body: '', status: 204 });
    });
    expect(await fleetUnlock.unlockHost({ auth, host: 'id:7' })).toMatchObject({ host_id: 7, pending_action: 'unlock' });
    expect(spy.mock.calls[2][0].url).toBe('https://fleet.example.com/api/v1/fleet/mdm/hosts/7/unlock');
    spy.mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.0.0' } });
      throw new HttpError({}, { status: 409, responseBody: { message: 'pending' } });
    });
    await expect(fleetUnlock.unlockHost({ auth, host: 'id:7' })).rejects.toThrow(/could not change the lock state/);
  });

  it('list activities rejects invalid From and To text', () => {
    expect(() => fleetActivities.toIso({ value: 'not a date', name: 'From', endOfDay: false })).toThrow('From is not a valid date.');
    expect(() => fleetActivities.resolveWindow({ startDate: undefined, endDate: 'last tuesday' })).toThrow('To is not a valid date.');
    expect(() => fleetActivities.resolveWindow({ startDate: '2026-12-02', endDate: '2026-12-01' })).toThrow('From must be on or before To.');
    expect(fleetActivities.resolveWindow({ startDate: '2026-12-01T00:00:00Z', endDate: '' })).toEqual({ start: '2026-12-01T00:00:00.000Z', end: undefined });
  });

  it('custom API call keeps a user Accept header and always sets the token', () => {
    const headers = fleetCustomApiCallInternals.headersOf({ custom: { accept: 'text/csv', authorization: 'x' }, auth: { Accept: 'application/json', Authorization: 'Bearer t' } });
    expect(headers).toEqual({ accept: 'text/csv', Authorization: 'Bearer t' });
  });

  it('list policies probes past the cap before reporting has_more', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.0.0' } });
      const p = Number(req.queryParams?.['page']);
      return ok({ body: { policies: p < 20 ? Array.from({ length: 100 }, (_, i) => ({ id: p * 100 + i })) : [] } });
    });
    const result = await fleetPolicies.listPolicies({ auth, fleetId: undefined, platform: undefined });
    expect(result).toMatchObject({ count: 2000, has_more: false });
  });

  it('list activities takes From and To as mappable text and sends them as ISO dates', async () => {
    const { listActivitiesAction } = await import('../src/lib/actions/list-activities');
    expect(listActivitiesAction.props['start_date']).toMatchObject({ type: 'SHORT_TEXT', displayName: 'From', placeholder: '2026-12-01T00:00:00Z', required: false });
    expect(listActivitiesAction.props['end_date']).toMatchObject({ type: 'SHORT_TEXT', displayName: 'To', placeholder: '2026-12-01T00:00:00Z', required: false });
    expect(listActivitiesAction.props).not.toHaveProperty('date_range');
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: { activities: [], meta: { has_next_results: false } } }));
    await fleetActivities.listActivities({ auth, limit: 5, filter: null, query: undefined, ...fleetActivities.resolveWindow({ startDate: '2026-12-01', endDate: '2026-12-02' }) });
    expect(spy.mock.calls[0][0].queryParams).toMatchObject({ start_created_at: '2026-12-01T00:00:00.000Z', end_created_at: '2026-12-02T23:59:59.999Z' });
  });

  it('list activities stops paging at the limit and takes has_more from meta', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      const p = Number(req.queryParams?.['page']);
      return ok({ body: { activities: Array.from({ length: 100 }, (_, i) => ({ id: 1000 - p * 100 - i, type: 'ran_script' })), meta: { has_next_results: true } } });
    });
    const result = await fleetActivities.listActivities({ auth, limit: 100, filter: null, query: undefined, start: undefined, end: undefined });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ count: 100, has_more: true });
  });

  it('wait mode poll error keeps the HTTP status', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/scripts/run')) return ok({ body: { host_id: 1, execution_id: 'abc' }, status: 202 });
      throw new HttpError({}, { status: 503, responseBody: {} });
    });
    let clock = 0;
    const error: unknown = await fleetRunScript.runScript({ auth, hostId: 1, scriptId: 3, scriptContents: undefined, mode: 'wait', timeoutSeconds: 60, now: () => clock, wait: async (ms) => { clock += ms; } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FleetApiError);
    expect(error).toMatchObject({ status: 503, message: expect.stringContaining('queued as abc') });
  });

  it('saved script dropdown stops at 5 pages', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: { scripts: [{ id: 1, name: 'a' }], meta: { has_next_results: true } } }));
    const result = await fleetRunScript.listScriptOptions(auth);
    expect(spy).toHaveBeenCalledTimes(5);
    expect(result.truncated).toBe(true);
  });

  it('fetchLatestMatching stops after 3 pages and says no match was found there', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: { activities: [{ id: 1, type: 'locked_host' }], meta: { has_next_results: true } } }));
    await expect(fleetActivity.fetchLatestMatching({ auth, filter: new Set(['ran_script']), limit: 5 })).rejects.toThrow('None of the newest 300');
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it('fetchLatestMatching sends a single type to the server and filters several types locally', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: { activities: [{ id: 3, type: 'ran_script' }, { id: 2, type: 'locked_host' }, { id: 1, type: 'unlocked_host' }], meta: { has_next_results: false } } }));
    await fleetActivity.fetchLatestMatching({ auth, filter: new Set(['ran_script']), limit: 5 });
    expect(spy.mock.calls[0][0].queryParams).toMatchObject({ activity_type: 'ran_script' });
    const several = await fleetActivity.fetchLatestMatching({ auth, filter: new Set(['ran_script', 'locked_host']), limit: 5 });
    expect(spy.mock.calls[1][0].queryParams?.['activity_type']).toBeUndefined();
    expect(several.map((a) => a.id)).toEqual([3, 2]);
  });

  it('webhook test sample has id null like live deliveries', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: { activities: [{ id: 3, type: 'ran_script' }], meta: { has_next_results: false } } }));
    const sample = await newActivityWebhook.sampleActivities({ auth, filter: null });
    expect(sample).toHaveLength(1);
    expect(sample[0]).toMatchObject({ id: null, type: 'ran_script' });
  });

  it('a To date without a time covers the whole day; From starts at midnight; empty sends no filter', () => {
    expect(fleetActivities.resolveWindow({ startDate: undefined, endDate: null })).toEqual({ start: undefined, end: undefined });
    expect(fleetActivities.resolveWindow({ startDate: '  ', endDate: '' })).toEqual({ start: undefined, end: undefined });
    expect(fleetActivities.resolveWindow({ startDate: '2026-12-01', endDate: '2026-12-01' })).toEqual({ start: '2026-12-01T00:00:00.000Z', end: '2026-12-01T23:59:59.999Z' });
    expect(fleetActivities.resolveWindow({ startDate: undefined, endDate: '2026-12-01T10:00:00Z' })).toEqual({ start: undefined, end: '2026-12-01T10:00:00.000Z' });
    expect(fleetActivities.resolveWindow({ startDate: '2026-12-01T10:00:00+02:00', endDate: undefined })).toEqual({ start: '2026-12-01T08:00:00.000Z', end: undefined });
  });

  it('webhook needs the stored secret and matches the query value', () => {
    const body = { type: 'ran_script', details: {} };
    expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'abc_DEF-123' }, sharedSecret: 'abc_DEF-123', filter: null })).toHaveLength(1);
    expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'wrong' }, sharedSecret: 'abc_DEF-123', filter: null })).toEqual([]);
    expect(newActivityWebhook.handleWebhook({ body, queryParams: {}, sharedSecret: null, filter: null })).toEqual([]);
    expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: '' }, sharedSecret: '', filter: null })).toEqual([]);
  });
});


describe('UI dropdowns and layout', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fleet dropdown reads /fleets on Fleet 5 and adds No fleet when asked', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.1.0' } });
      return ok({ body: { fleets: [{ id: 2, name: 'Workstations' }, { name: 'no id' }] } });
    });
    expect(await fleetProps.fleetDropdownState({ auth, includeNoFleet: true })).toEqual({
      disabled: false,
      options: [{ label: 'No fleet', value: 0 }, { label: 'Workstations', value: 2 }],
    });
    expect(spy.mock.calls[1][0].url).toBe('https://fleet.example.com/api/v1/fleet/fleets');
    expect((await fleetProps.fleetDropdownState({ auth, includeNoFleet: false })).options).toEqual([{ label: 'Workstations', value: 2 }]);
  });

  it('fleet dropdown reads /teams on Fleet 4', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '4.60.0' } });
      return ok({ body: { teams: [{ id: 5, name: 'Servers' }] } });
    });
    expect((await fleetProps.fleetDropdownState({ auth, includeNoFleet: false })).options).toEqual([{ label: 'Servers', value: 5 }]);
    expect(spy.mock.calls[1][0].url).toBe('https://fleet.example.com/api/v1/fleet/teams');
  });

  it('fleet dropdown shows the Premium placeholder on Fleet Free and the reason on other errors', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.1.0' } });
      throw new HttpError({}, { status: 402, responseBody: { message: 'requires premium' } });
    });
    expect(await fleetProps.fleetDropdownState({ auth, includeNoFleet: true })).toEqual({ disabled: true, options: [], placeholder: 'Fleets need Fleet Premium. Leave empty.' });
    vi.restoreAllMocks();
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.1.0' } });
      throw new HttpError({}, { status: 403, responseBody: { message: 'forbidden' } });
    });
    expect((await fleetProps.fleetDropdownState({ auth, includeNoFleet: true })).placeholder).toBe('This API user cannot list fleets.');
    vi.restoreAllMocks();
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.1.0' } });
      throw new HttpError({}, { status: 404, responseBody: { message: 'Not found' } });
    });
    expect((await fleetProps.fleetDropdownState({ auth, includeNoFleet: true })).placeholder).toMatch(/^Could not load fleets: /);
    vi.restoreAllMocks();
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.1.0' } });
      throw new HttpError({}, { status: 500, responseBody: { message: 'boom' } });
    });
    expect((await fleetProps.fleetDropdownState({ auth, includeNoFleet: true })).placeholder).toMatch(/^Could not load fleets: .*boom/);
  });

  it('fleet dropdown says when there are no fleets and when the list is cut at 500', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.0.0' } });
      return ok({ body: { fleets: [] } });
    });
    expect(await fleetProps.fleetDropdownState({ auth, includeNoFleet: false })).toEqual({ disabled: false, options: [], placeholder: 'No fleets in Fleet' });
    expect(await fleetProps.fleetDropdownState({ auth, includeNoFleet: true })).toEqual({ disabled: false, options: [{ label: 'No fleet', value: 0 }], placeholder: 'No fleets in Fleet' });
    vi.restoreAllMocks();
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.0.0' } });
      const perPage = Number(req.queryParams?.['per_page']);
      return ok({ body: { fleets: Array.from({ length: perPage }, (_, i) => ({ id: i + 1, name: `F${i + 1}` })) } });
    });
    const state = await fleetProps.fleetDropdownState({ auth, includeNoFleet: false });
    expect(state.options).toHaveLength(500);
    expect(state.placeholder).toBe('Showing the first 500 fleets. Map a fleet ID for others.');
    expect(spy.mock.calls.at(-1)?.[0].queryParams).toEqual({ page: '500', per_page: '1' });
  });

  it('host actions fail with "Choose a host" before any request when host is empty', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    await expect(fleetHostDetails.getHost({ auth, host: null, excludeSoftware: true })).rejects.toThrow(/^Choose a host/);
    await expect(fleetLock.lockHost({ auth, host: undefined, viewPin: false })).rejects.toThrow(/^Choose a host/);
    await expect(fleetUnlock.unlockHost({ auth, host: '  ' })).rejects.toThrow(/^Choose a host/);
    await expect(fleetClient.resolveHostId({ auth, host: null })).rejects.toThrow(/^Choose a host/);
    expect(spy).not.toHaveBeenCalled();
  });

  it('host dropdown notes that only the first 50 hosts are listed', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: { hosts: Array.from({ length: 50 }, (_, i) => ({ id: i + 1, hostname: `h${i + 1}` })) } }));
    const state = await fleetProps.hostDropdownState({ auth, search: undefined });
    expect(state.options).toHaveLength(50);
    expect(state.placeholder).toMatch(/^Showing the first 50 hosts\. Type to search; a host picked by search stays saved/);
  });

  it('Only Known Exploits accepts mapped yes/true/1 in any case', () => {
    expect([true, 1, 'yes', 'Yes', 'TRUE', ' 1 '].map((value) => fleetProps.readYes(value))).toEqual([true, true, true, true, true, true]);
    expect([false, 0, 'no', 'No', '', undefined, null, 'maybe'].map((value) => fleetProps.readYes(value))).toEqual([false, false, false, false, false, false, false, false]);
  });

  it('host dropdown searches hosts and returns id:<n> values that resolve without a lookup', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(ok({ body: { hosts: [{ id: 42, display_name: 'Jane MacBook', hardware_serial: 'C02XYZ' }, { id: 7, hostname: 'srv-1', hardware_serial: '' }] } }));
    const state = await fleetProps.hostDropdownState({ auth, search: ' jane ' });
    expect(state).toEqual({ disabled: false, options: [{ label: 'Jane MacBook (C02XYZ)', value: 'id:42' }, { label: 'srv-1', value: 'id:7' }] });
    expect(spy.mock.calls[0][0].url).toBe('https://fleet.example.com/api/v1/fleet/hosts');
    expect(spy.mock.calls[0][0].queryParams).toEqual({ query: 'jane', page: '0', per_page: '50', order_key: 'display_name', order_direction: 'asc' });
    spy.mockClear();
    expect(await fleetClient.resolveHostId({ auth, host: state.options[0].value })).toBe(42);
    expect(spy).not.toHaveBeenCalled();
  });

  it('host dropdown with an empty search lists the first hosts and keeps mapped serials working', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      if (req.url.endsWith('/hosts')) return ok({ body: { hosts: [] } });
      if (req.url.endsWith('/version')) return ok({ body: { version: '5.0.0' } });
      return ok({ body: { host: { id: 9 } } });
    });
    const state = await fleetProps.hostDropdownState({ auth, search: undefined });
    expect(state.options).toEqual([]);
    expect(state.placeholder).toMatch(/Map a serial number/);
    expect(spy.mock.calls[0][0].queryParams).not.toHaveProperty('query');
    expect(await fleetClient.resolveHostId({ auth, host: 'C02XYZ123' })).toBe(9);
    expect(spy.mock.calls.at(-1)?.[0].url).toBe('https://fleet.example.com/api/v1/fleet/hosts/C02XYZ123');
  });

  it('host dropdown reports load errors as a disabled placeholder', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 401, responseBody: {} }));
    const state = await fleetProps.hostDropdownState({ auth, search: 'x' });
    expect(state.disabled).toBe(true);
    expect(state.placeholder).toMatch(/^Could not load hosts/);
  });

  it('sets advanced, placeholders, warnings and distinct labels', async () => {
    const { listHostsAction } = await import('../src/lib/actions/list-hosts');
    const { listPoliciesAction } = await import('../src/lib/actions/list-policies');
    const { getHostAction } = await import('../src/lib/actions/get-host');
    const { lockHostAction } = await import('../src/lib/actions/lock-host');
    const { listSoftwareAction } = await import('../src/lib/actions/list-software');
    const { newActivityWebhookTrigger } = await import('../src/lib/triggers/new-activity-webhook');
    expect(listHostsAction.props['fleet_id']).toMatchObject({ type: 'DROPDOWN', advanced: true, displayName: 'Fleet' });
    expect(listHostsAction.props['limit']).toMatchObject({ advanced: true });
    expect(listHostsAction.props['host']).toBeUndefined();
    expect(listPoliciesAction.props['fleet_id']).toMatchObject({ type: 'DROPDOWN', advanced: true });
    const { listVulnerableSoftwareAction } = await import('../src/lib/actions/list-vulnerabilities');
    expect(listVulnerableSoftwareAction.props['fleet_id']).toMatchObject({ type: 'DROPDOWN', advanced: true, displayName: 'Fleet' });
    expect(listVulnerableSoftwareAction.description).not.toMatch(/still/);
    expect(listSoftwareAction.props).not.toHaveProperty('vulnerable');
    expect(listSoftwareAction.aiMetadata?.description).toMatch(/List Vulnerable Software/);
    expect(listHostsAction.props['query']).toMatchObject({ placeholder: 'Hostname, serial, UUID, IP or email' });
    expect(listHostsAction.aiMetadata?.description).toMatch(/id:<n>/);
    expect(getHostAction.props['host']).toMatchObject({ type: 'DROPDOWN', required: true, refreshOnSearch: true });
    expect(getHostAction.props['exclude_software']).toMatchObject({ advanced: true });
    expect(lockHostAction.props['lock_warning']).toMatchObject({ type: 'MARKDOWN', variant: 'WARNING' });
    expect(newActivityWebhookTrigger.props).not.toHaveProperty('setup');
    expect(newActivityWebhookTrigger.props).not.toHaveProperty('shared_secret');
    expect(newActivityWebhookTrigger.props['replace_warning']).toMatchObject({ variant: 'WARNING' });
    expect(newActivityWebhookTrigger.props['other_activity_types']).toMatchObject({ advanced: true, placeholder: 'ran_script, locked_host' });
    const titles = listSoftwareAction.outputSchema?.fields.find((field) => field.key === 'software_titles');
    const labels = (titles?.listItems ?? []).map((field) => field.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toEqual(expect.arrayContaining(['Host Count', 'Version Count', 'Versions']));
  });
});
