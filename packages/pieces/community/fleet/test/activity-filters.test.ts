import { httpClient } from '@activepieces/pieces-common';
import { Store } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FleetActivity, fleetActivity } from '../src/lib/common/activity';
import { newActivityPolling } from '../src/lib/triggers/new-activity';
import { newActivityWebhook } from '../src/lib/triggers/new-activity-webhook';

const auth = { serverUrl: 'https://fleet.example.com', apiToken: 'tok' };

function act({ id = 1, type = 'ran_script', email = 'jane@example.com', name = 'Jane Admin', details = {} }: { id?: number | null; type?: string; email?: string | null; name?: string | null; details?: Record<string, unknown> }): FleetActivity {
  return { id, type, created_at: null, actor_id: 1, actor_full_name: name, actor_email: email, fleet_initiated: false, details };
}

function match({ activity, actor, host, details }: { activity: FleetActivity; actor?: unknown; host?: unknown; details?: unknown }): boolean {
  return fleetActivity.matchesFields({ activity, filter: fleetActivity.buildFieldFilter({ actor, host, details }) });
}

function memoryStore({ initial }: { initial: Record<string, unknown> }): Store {
  const data = new Map<string, string>(Object.entries(initial).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    async put<T>(key: string, value: T): Promise<T> { data.set(key, JSON.stringify(value)); return value; },
    async get<T>(key: string): Promise<T | null> { const raw = data.get(key); if (raw === undefined) return null; const parsed: T = JSON.parse(raw); return parsed; },
    async delete(key: string): Promise<void> { data.delete(key); },
  };
}

describe('field filters', () => {
  it('empty or unset filters pass everything through', () => {
    expect(fleetActivity.buildFieldFilter({ actor: undefined, host: undefined, details: undefined })).toBeNull();
    expect(fleetActivity.buildFieldFilter({ actor: '  ', host: '', details: {} })).toBeNull();
    expect(match({ activity: act({ email: null, name: null }) })).toBe(true);
  });

  it('actor matches email or full name, case-insensitive and exact', () => {
    expect(match({ activity: act({}), actor: 'JANE@example.com' })).toBe(true);
    expect(match({ activity: act({}), actor: ' jane admin ' })).toBe(true);
    expect(match({ activity: act({}), actor: 'jane' })).toBe(false);
    expect(match({ activity: act({ email: null, name: null }), actor: 'jane@example.com' })).toBe(false);
  });

  it('host as id:<n> matches host_id and host_ids', () => {
    expect(match({ activity: act({ details: { host_id: 7 } }), host: 'id:7' })).toBe(true);
    expect(match({ activity: act({ details: { host_id: 8 } }), host: 'id:7' })).toBe(false);
    expect(match({ activity: act({ details: { host_ids: [1, 7, 9] } }), host: 'id:7' })).toBe(true);
    expect(match({ activity: act({ details: { host_ids: [1, 9] } }), host: 'id:7' })).toBe(false);
  });

  it('host as text matches display name(s), serial or UUID', () => {
    expect(match({ activity: act({ details: { host_id: 7, host_display_name: 'MacBook-Jane' } }), host: 'macbook-jane' })).toBe(true);
    expect(match({ activity: act({ details: { host_display_names: ['a', 'Linux-Server'] } }), host: 'linux-server' })).toBe(true);
    expect(match({ activity: act({ details: { host_serial: 'C02ABC' } }), host: 'c02abc' })).toBe(true);
    expect(match({ activity: act({ details: { host_uuid: 'UUID-1' } }), host: 'uuid-1' })).toBe(true);
    expect(match({ activity: act({ details: { host_display_name: 'other' } }), host: 'macbook-jane' })).toBe(false);
    expect(match({ activity: act({ details: { host_id: 7 } }), host: 'macbook-jane' })).toBe(false);
  });

  it('activity with no host info does not match a host filter', () => {
    expect(match({ activity: act({ details: { policy_id: 1 } }), host: 'id:7' })).toBe(false);
    expect(match({ activity: act({}), host: 'macbook-jane' })).toBe(false);
  });

  it('detail matches compare strings, numbers and booleans case-insensitively', () => {
    const activity = act({ details: { policy_id: 12, async: true, script_name: 'Wipe.sh' } });
    expect(match({ activity, details: { policy_id: '12' } })).toBe(true);
    expect(match({ activity, details: { policy_id: 12, async: 'TRUE', script_name: 'wipe.SH' } })).toBe(true);
    expect(match({ activity, details: { async: false } })).toBe(false);
    expect(match({ activity, details: { policy_id: '13' } })).toBe(false);
  });

  it('a missing details key is no match', () => {
    expect(match({ activity: act({ details: { policy_id: 12 } }), details: { team_id: '1' } })).toBe(false);
    expect(match({ activity: act({ details: { team_id: null } }), details: { team_id: 'null' } })).toBe(false);
  });

  it('filters combine with AND, including the type filter in the webhook', () => {
    const body = { type: 'ran_script', actor_email: 'jane@example.com', actor_full_name: 'Jane', details: { host_id: 7, policy_id: 3 } };
    const fieldFilter = fleetActivity.buildFieldFilter({ actor: 'jane@example.com', host: 'id:7', details: { policy_id: 3 } });
    expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'k' }, sharedSecret: 'k', filter: new Set(['ran_script']), fieldFilter })).toHaveLength(1);
    expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'k' }, sharedSecret: 'k', filter: new Set(['locked_host']), fieldFilter })).toEqual([]);
    const wrongActor = fleetActivity.buildFieldFilter({ actor: 'bob@example.com', host: 'id:7', details: { policy_id: 3 } });
    expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'k' }, sharedSecret: 'k', filter: null, fieldFilter: wrongActor })).toEqual([]);
    const wrongDetail = fleetActivity.buildFieldFilter({ actor: 'jane@example.com', host: 'id:7', details: { policy_id: 4 } });
    expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'k' }, sharedSecret: 'k', filter: null, fieldFilter: wrongDetail })).toEqual([]);
  });
});

describe('webhook edge cases with field filters', () => {
  const janeFilter = fleetActivity.buildFieldFilter({ actor: 'jane@example.com', host: undefined, details: undefined });
  const janeBody = { type: 'ran_script', actor_email: 'jane@example.com', details: {} };

  it('the shared secret is checked before the filters', () => {
    const run = ({ body, secret }: { body: unknown; secret: string | undefined }) =>
      newActivityWebhook.handleWebhook({ body, queryParams: secret === undefined ? {} : { secret }, sharedSecret: 's3cret_ok', filter: null, fieldFilter: janeFilter });
    expect(run({ body: janeBody, secret: undefined })).toEqual([]);
    expect(run({ body: janeBody, secret: 'nope' })).toEqual([]);
    expect(run({ body: janeBody, secret: 's3cret_ok' })).toHaveLength(1);
    expect(run({ body: { ...janeBody, actor_email: 'bob@example.com' }, secret: 's3cret_ok' })).toEqual([]);
  });

  it('bodies that are not an activity start no run', () => {
    for (const body of [{}, [janeBody], 'hello', null, 42, { actor_email: 'jane@example.com', details: {} }, { ...janeBody, type: '' }]) {
      expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'k' }, sharedSecret: 'k', filter: null, fieldFilter: janeFilter })).toEqual([]);
    }
  });

  it('null or array details are read as empty details', () => {
    for (const details of [null, [1, 2]]) {
      const body = { ...janeBody, details };
      expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'k' }, sharedSecret: 'k', filter: null, fieldFilter: janeFilter }).map((a) => a.details)).toEqual([{}]);
      const hostFilter = fleetActivity.buildFieldFilter({ actor: undefined, host: 'id:1', details: undefined });
      expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'k' }, sharedSecret: 'k', filter: null, fieldFilter: hostFilter })).toEqual([]);
    }
  });

  it('null and object activity detail values never match', () => {
    for (const value of [null, { id: 12 }]) {
      expect(match({ activity: act({ details: { policy_id: value } }), details: { policy_id: '12' } })).toBe(false);
    }
  });

  it('id:<n> matches only the host ID, and a bare number only a name, as in the host actions', () => {
    expect(match({ activity: act({ details: { host_display_name: '7' } }), host: 'id:7' })).toBe(false);
    expect(match({ activity: act({ details: { host_id: 7, host_display_name: 'Lab Mac' } }), host: 'id:7' })).toBe(true);
    expect(match({ activity: act({ details: { host_id: 9, host_display_name: '7' } }), host: '7' })).toBe(true);
    expect(match({ activity: act({ details: { host_id: 7, host_display_name: 'Lab Mac' } }), host: '7' })).toBe(false);
  });

  it('type filter and actor full name combine with AND', () => {
    const fieldFilter = fleetActivity.buildFieldFilter({ actor: 'Jane Admin', host: undefined, details: undefined });
    const body = { type: 'locked_host', actor_email: 'x@example.com', actor_full_name: 'Jane Admin', details: {} };
    const filter = new Set(['locked_host']);
    expect(newActivityWebhook.handleWebhook({ body, queryParams: { secret: 'k' }, sharedSecret: 'k', filter, fieldFilter })).toHaveLength(1);
    expect(newActivityWebhook.handleWebhook({ body: { ...body, actor_full_name: 'Bob' }, queryParams: { secret: 'k' }, sharedSecret: 'k', filter, fieldFilter })).toEqual([]);
    expect(newActivityWebhook.handleWebhook({ body: { ...body, type: 'ran_script' }, queryParams: { secret: 'k' }, sharedSecret: 'k', filter, fieldFilter })).toEqual([]);
  });
});

describe('polling with field filters', () => {
  afterEach(() => vi.restoreAllMocks());

  it('a filtered-out burst still advances the cursor and does not re-fire', async () => {
    const feed = Array.from({ length: 150 }, (_, i) => ({ id: 11 + i, type: 'ran_script', actor_email: i === 149 ? 'jane@example.com' : 'bob@example.com', details: { host_id: 1 } }));
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      const after = Number(req.queryParams?.['after']);
      const perPage = Number(req.queryParams?.['per_page']);
      return { status: 200, headers: {}, body: { activities: feed.filter((row) => row.id > after).slice(0, perPage) } };
    });
    const store = memoryStore({ initial: { [newActivityPolling.CURSOR_KEY]: 10 } });
    const fieldFilter = fleetActivity.buildFieldFilter({ actor: 'jane@example.com', host: undefined, details: undefined });
    const first = await newActivityPolling.pollActivities({ auth, store, filter: null, fieldFilter });
    expect(first.map((a) => a.id)).toEqual([160]);
    expect(await store.get(newActivityPolling.CURSOR_KEY)).toBe(160);
    expect(await newActivityPolling.pollActivities({ auth, store, filter: null, fieldFilter })).toEqual([]);
  });

  it('test samples apply the field filters', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { activities: [{ id: 2, type: 'ran_script', details: { host_id: 5 } }, { id: 1, type: 'ran_script', details: { host_id: 7 } }], meta: { has_next_results: false } } });
    const fieldFilter = fleetActivity.buildFieldFilter({ actor: undefined, host: 'id:7', details: undefined });
    expect((await fleetActivity.fetchLatestMatching({ auth, filter: null, fieldFilter, limit: 5 })).map((a) => a.id)).toEqual([1]);
    expect((await newActivityWebhook.sampleActivities({ auth, filter: null, fieldFilter })).map((a) => a.details)).toEqual([{ host_id: 7 }]);
  });
});

describe('mapped values in filters', () => {
  it('a host mapped as a number is read like typed digits, as a name, the way the host actions read it', () => {
    expect(match({ activity: act({ details: { host_id: 42 } }), host: 42 })).toBe(false);
    expect(match({ activity: act({ details: { host_id: 7, host_serial: '42' } }), host: 42 })).toBe(true);
    expect(match({ activity: act({ details: { host_ids: [1, 42] } }), host: 'id:42' })).toBe(true);
  });

  it('a detail pair matches any item of a list value', () => {
    expect(match({ activity: act({ details: { host_ids: [1, 2] } }), details: { host_ids: '2' } })).toBe(true);
    expect(match({ activity: act({ details: { host_ids: [1, 2] } }), details: { host_ids: '3' } })).toBe(false);
  });
});

describe('host typed as digits', () => {
  it('matches a host whose name or serial is those digits, never the host with that ID', () => {
    expect(match({ activity: act({ details: { host_id: 12 } }), host: '12' })).toBe(false);
    expect(match({ activity: act({ details: { host_id: 7, host_display_name: '12' } }), host: '12' })).toBe(true);
    expect(match({ activity: act({ details: { host_id: 7, host_display_name: '0' } }), host: '0' })).toBe(true);
    expect(match({ activity: act({ details: { host_id: 7, host_display_name: '123456789012345678901' } }), host: '123456789012345678901' })).toBe(true);
  });

  it('id:<n> matches the host ID only, never a host whose name is those digits', () => {
    expect(match({ activity: act({ details: { host_id: 12 } }), host: 'id:12' })).toBe(true);
    expect(match({ activity: act({ details: { host_id: 12 } }), host: 'ID: 12' })).toBe(true);
    expect(match({ activity: act({ details: { host_id: 7, host_display_name: '12' } }), host: 'id:12' })).toBe(false);
  });
});

describe('preflight fixes', () => {
  afterEach(() => vi.restoreAllMocks());

  it('detail keys match in any case, as the help text says', () => {
    expect(match({ activity: act({ details: { policy_id: 12 } }), details: { Policy_ID: '12' } })).toBe(true);
    expect(match({ activity: act({ details: { Policy_Name: 'Disk' } }), details: { policy_name: 'disk' } })).toBe(true);
  });

  it('a list value matches any of its items', () => {
    expect(match({ activity: act({ details: { policy_id: 12 } }), details: { policy_id: ['7', 12] } })).toBe(true);
    expect(match({ activity: act({ details: { policy_id: 13 } }), details: { policy_id: ['7', 12] } })).toBe(false);
  });

  it('a blank value is ignored like any empty filter, a nested object fails with a clear error', () => {
    for (const value of ['', '  ', null, [], ['']]) {
      expect(fleetActivity.buildFieldFilter({ actor: undefined, host: undefined, details: { policy_id: value } })).toBeNull();
    }
    expect(match({ activity: act({ details: { policy_id: 12, host_id: 3 } }), details: { policy_id: '', host_id: '3' } })).toBe(true);
    for (const value of [{ id: 1 }, [{ id: 1 }]]) {
      expect(() => fleetActivity.buildFieldFilter({ actor: undefined, host: undefined, details: { policy_id: value } })).toThrow('Detail Matches: the value for "policy_id" must be text, a number, true/false or a list of those, not a nested object.');
    }
  });

  it('hides the secret in webhook URLs Fleet records in activity details', () => {
    const activity = fleetActivity.normaliseActivity({ type: 'edited_activity_automations', details: { webhook_url: 'https://cloud.activepieces.com/api/v1/webhooks/F1?secret=abc123', enabled: true } });
    expect(activity?.details).toEqual({ webhook_url: 'https://cloud.activepieces.com/api/v1/webhooks/F1?secret=REDACTED', enabled: true });
    expect(fleetActivity.normaliseActivity({ type: 'x', details: { note: 'secret= is a word' } })?.details).toEqual({ note: 'secret= is a word' });
    expect(fleetActivity.normaliseActivity({ type: 'x', details: { note: 'webhook (https://h/w?secret=s1) saved', raw: '{"url":"https://h/w?secret=s1","on":true}' } })?.details).toEqual({ note: 'webhook (https://h/w?secret=REDACTED) saved', raw: '{"url":"https://h/w?secret=REDACTED","on":true}' });
    expect(fleetActivity.normaliseActivity({ type: 'x', details: { webhook_url: 'https://siem.example.com/in?secret=ab/cd==!$*&x=1' } })?.details).toEqual({ webhook_url: 'https://siem.example.com/in?secret=REDACTED&x=1' });
    expect(fleetActivity.normaliseActivity({ type: 'x', details: { webhook_url: 'https://h/x?a=b%20c&secret=s1#f' } })?.details).toEqual({ webhook_url: 'https://h/x?a=b%20c&secret=REDACTED#f' });
    expect(fleetActivity.normaliseActivity({ type: 'x', details: { note: 'set to https://h/w?secret=s1 by admin' } })?.details).toEqual({ note: 'set to https://h/w?secret=REDACTED by admin' });
  });

  it('Test says so when no match is found in the newest activities it scans', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { activities: [{ id: 2, type: 'ran_script', details: { host_id: 5 } }], meta: { has_next_results: true } } });
    const fieldFilter = fleetActivity.buildFieldFilter({ actor: undefined, host: 'id:7', details: undefined });
    await expect(fleetActivity.fetchLatestMatching({ auth, filter: null, fieldFilter, limit: 5 })).rejects.toThrow('None of the newest 300 Fleet activities match these filters.');
    await expect(fleetActivity.fetchLatestMatching({ auth, filter: new Set(['a', 'b']), fieldFilter: null, limit: 5 })).rejects.toThrow('None of the newest 300');
  });

  it('redacts a secret holding punctuation, in any case, and inside nested details', () => {
    expect(fleetActivity.normaliseActivity({ type: 'x', details: { webhook_url: 'https://siem.example.com/in?secret=ab,cd(ef)[g]{h}\'i' } })?.details).toEqual({ webhook_url: 'https://siem.example.com/in?secret=REDACTED' });
    expect(fleetActivity.normaliseActivity({ type: 'x', details: { webhook_url: 'https://h/w?SECRET=abc&x=1' } })?.details).toEqual({ webhook_url: 'https://h/w?SECRET=REDACTED&x=1' });
    const nested = fleetActivity.normaliseActivity({ type: 'x', details: { urls: ['https://h/w?secret=abc'], settings: { url: 'https://h/w?secret=abc', count: 2 } } })?.details;
    expect(nested).toEqual({ urls: ['https://h/w?secret=REDACTED'], settings: { url: 'https://h/w?secret=REDACTED', count: 2 } });
  });

  it('keeps the punctuation and the next URL after a redacted secret', () => {
    expect(fleetActivity.normaliseActivity({ type: 'x', details: { note: 'set to (https://h/w?secret=s1), then https://h/w?secret=s2. Done' } })?.details).toEqual({ note: 'set to (https://h/w?secret=REDACTED), then https://h/w?secret=REDACTED. Done' });
    expect(fleetActivity.normaliseActivity({ type: 'x', details: { urls: "['https://h/w?secret=s1','https://other/x']", list: 'https://a/?secret=s1,https://b/' } })?.details).toEqual({ urls: "['https://h/w?secret=REDACTED','https://other/x']", list: 'https://a/?secret=REDACTED,https://b/' });
    expect(fleetActivity.normaliseActivity({ type: 'x', details: { a: "['https://h/w?secret=s1','abc']", b: '{https://h/w?secret=s;1}', c: 'see https://h/w?secret=a,b)c now' } })?.details).toEqual({ a: "['https://h/w?secret=REDACTED','abc']", b: '{https://h/w?secret=REDACTED}', c: 'see https://h/w?secret=REDACTED now' });
  });

  it('redacts long hostile values in linear time', () => {
    for (const piece of [')', 'a', ',https://x', '?secret=', '?secret=xhttps://h', "'?secret="]) {
      const started = Date.now();
      fleetActivity.normaliseActivity({ type: 'x', details: { v: 'https://h/w?secret=' + piece.repeat(50000) + 'x' } });
      expect(Date.now() - started).toBeLessThan(2000);
    }
  });

  it('treats a no-break space as a space and finds a full-width detail key', () => {
    expect(match({ activity: act({ details: { host_id: 3, host_display_name: 'Anna\u00a0MacBook' } }), host: 'anna  macbook' })).toBe(true);
    expect(match({ activity: act({ details: { policy_id: 12 } }), details: { '\uff50olicy_id': '\uff11\uff12' } })).toBe(true);
  });

  it('does not fold superscripts or circled digits into plain ones', () => {
    expect(match({ activity: act({ details: { host_id: 3, host_display_name: 'host\u00b2' } }), host: 'host2' })).toBe(false);
    expect(match({ activity: act({ details: { host_id: 3, host_display_name: 'Bob\u2019s \u201cLab\u201d Mac' } }), host: 'Bob\'s "Lab" Mac' })).toBe(true);
  });

  it('matches a numeric detail typed with a leading zero or a decimal', () => {
    expect(match({ activity: act({ details: { policy_id: 12 } }), details: { policy_id: '012' } })).toBe(true);
    expect(match({ activity: act({ details: { policy_id: 12 } }), details: { policy_id: '12.0' } })).toBe(true);
    expect(match({ activity: act({ details: { policy_id: 12 } }), details: { policy_id: '13' } })).toBe(false);
    expect(match({ activity: act({ details: { policy_ids: [3, 12] } }), details: { policy_ids: '012' } })).toBe(true);
  });

  it('matches full-width host filters and names the same as their plain forms', () => {
    expect(match({ activity: act({ details: { host_id: 42 } }), host: '\uff49\uff44:\uff14\uff12' })).toBe(true);
    expect(match({ activity: act({ details: { host_id: 3, host_display_name: 'Annas-MacBook' } }), host: '\uff21nnas-MacBook' })).toBe(true);
  });

  it('matches a host name typed with a straight apostrophe against a typographic one', () => {
    expect(match({ activity: act({ details: { host_id: 3, host_display_name: 'Anna\u2019s MacBook Pro' } }), host: "Anna's MacBook Pro" })).toBe(true);
  });

  it('names the activity type in the no-match message when Test scanned one type', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { activities: [{ id: 2, type: 'ran_script', details: { host_id: 5 } }], meta: { has_next_results: true } } });
    const fieldFilter = fleetActivity.buildFieldFilter({ actor: undefined, host: 'id:7', details: undefined });
    await expect(fleetActivity.fetchLatestMatching({ auth, filter: new Set(['ran_script']), fieldFilter, limit: 5 })).rejects.toThrow('None of the newest 300 Fleet ran_script activities match these filters.');
  });
});
