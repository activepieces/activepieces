import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fleetActivitiesWebhook } from '../src/lib/common/activities-webhook';
import { fleetClient } from '../src/lib/common/client';
import { newActivityWebhook, newActivityWebhookTrigger } from '../src/lib/triggers/new-activity-webhook';
import { newActivityTrigger } from '../src/lib/triggers/new-activity';
import { AppConnectionType, Store } from '@activepieces/pieces-framework';
import { createMockPollingTriggerContext } from '../../../../pieces/framework/src/lib/test';

const auth = { serverUrl: 'https://fleet.example.com', apiToken: 'tok' };
const flowUrl = 'https://cloud.activepieces.com/api/v1/webhooks/FLOW1';
const testUrl = `${flowUrl}/test`;

function readHook(body: unknown): { enabled: boolean; destinationUrl: string } {
  const settings = fleetClient.isRecord(body) && fleetClient.isRecord(body['webhook_settings']) ? body['webhook_settings'] : {};
  const hook = fleetClient.isRecord(settings['activities_webhook']) ? settings['activities_webhook'] : {};
  return { enabled: hook['enable_activities_webhook'] === true, destinationUrl: fleetClient.readString(hook['destination_url']) ?? '' };
}

function fakeFleet({ destinationUrl = '', enabled = false, gitops = false, forbidGet = false, forbidPatch = false, overwriteAfterPatch }: { destinationUrl?: string; enabled?: boolean; gitops?: boolean; forbidGet?: boolean; forbidPatch?: boolean; overwriteAfterPatch?: string }) {
  const state = { destinationUrl, enabled };
  const patches: unknown[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    expect(request.url).toBe('https://fleet.example.com/api/v1/fleet/config');
    if (request.method === HttpMethod.GET) {
      if (forbidGet) return Promise.reject({ response: { status: 403, body: { message: 'forbidden' } } });
      return { status: 200, headers: {}, body: { webhook_settings: { activities_webhook: { enable_activities_webhook: state.enabled, destination_url: state.destinationUrl } }, gitops: { gitops_mode_enabled: gitops } } };
    }
    if (forbidPatch) return Promise.reject({ response: { status: 403, body: { message: 'forbidden' } } });
    expect(request.redactBodyInErrors).toBe(true);
    patches.push(request.body);
    const hook = readHook(request.body);
    state.enabled = hook.enabled;
    state.destinationUrl = overwriteAfterPatch ?? hook.destinationUrl;
    return { status: 200, headers: {}, body: {} };
  });
  return { state, patches };
}

describe('activities webhook auto-registration', () => {
  it('reads back only after any write that raced this one must have landed (two 5 s /config timeouts)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const fleet = fakeFleet({});
      const spy = vi.mocked(httpClient.sendRequest);
      let settled = false;
      const pending = fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k' }).then(() => {
        settled = true;
      });
      for (let turn = 0; turn < 10_000 && (fleet.patches.length === 0 || vi.getTimerCount() === 0); turn++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      expect(fleet.patches).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(1);
      await vi.advanceTimersByTimeAsync(10_999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await pending;
      expect(settled).toBe(true);
      expect(spy.mock.calls.every(([request]) => request.timeout === 5000)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  afterEach(() => vi.restoreAllMocks());

  it('registers when Fleet has no activities webhook', async () => {
    const fleet = fakeFleet({});
    expect(await fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: '', settleMs: 0 })).toEqual({ outcome: 'registered', destinationUrl: flowUrl });
    expect(fleet.state).toEqual({ destinationUrl: flowUrl, enabled: true });
  });

  it('adds the shared secret to the registered URL', async () => {
    const fleet = fakeFleet({});
    await fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'abc_1', settleMs: 0 });
    expect(fleet.state.destinationUrl).toBe(`${flowUrl}?secret=abc_1`);
  });

  it('reuses its own URL without writing', async () => {
    const fleet = fakeFleet({ destinationUrl: flowUrl, enabled: true });
    expect((await fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: '', settleMs: 0 })).outcome).toBe('reused');
    expect(fleet.patches).toHaveLength(0);
  });

  it('takes over its own URL set by hand with another secret, a trailing slash or the test path', async () => {
    for (const existing of [`${flowUrl}?secret=old`, `${flowUrl}/`, testUrl]) {
      const fleet = fakeFleet({ destinationUrl: existing, enabled: true });
      expect((await fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'new', settleMs: 0 })).outcome).toBe('registered');
      expect(fleet.state.destinationUrl).toBe(`${flowUrl}?secret=new`);
      vi.restoreAllMocks();
    }
  });

  it('refuses to replace another URL, even when that webhook is turned off', async () => {
    for (const [enabled, message] of [[true, 'Fleet already sends activities to siem.example.com, and Fleet allows only one URL. Clear it in Fleet, or use the New Activity trigger.'], [false, 'Fleet has a turned-off activities webhook set to siem.example.com, and Fleet allows only one URL. Clear it in Fleet, or use the New Activity trigger.']] as const) {
      const fleet = fakeFleet({ destinationUrl: 'https://siem.example.com/ingest?token=x', enabled });
      await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: '', settleMs: 0 })).rejects.toThrow(message);
      expect(fleet.patches).toHaveLength(0);
      vi.restoreAllMocks();
    }
  });

  it('does not treat another flow on the same server as its own', async () => {
    fakeFleet({ destinationUrl: 'https://cloud.activepieces.com/api/v1/webhooks/FLOW2', enabled: true });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k', settleMs: 0 })).rejects.toThrow('Activepieces flow FLOW2 already uses the Fleet activities webhook, and Fleet allows only one. Clear the URL in Fleet (or turn that flow off if it still uses this trigger), or use the New Activity trigger.');
  });

  it('never registers the builder test URL', async () => {
    const fleet = fakeFleet({});
    expect(await fleetActivitiesWebhook.register({ auth, webhookUrl: testUrl, secret: '', settleMs: 0 })).toEqual({ outcome: 'skipped_test' });
    expect(fleet.patches).toHaveLength(0);
  });

  it('refuses to turn on without admin rights or under GitOps', async () => {
    fakeFleet({ forbidGet: true });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k', settleMs: 0 })).rejects.toThrow(/needs an API token from a Fleet global admin/);
    vi.restoreAllMocks();
    fakeFleet({ forbidPatch: true });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k', settleMs: 0 })).rejects.toThrow(/needs an API token from a Fleet global admin/);
    vi.restoreAllMocks();
    const fleet = fakeFleet({ gitops: true });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k', settleMs: 0 })).rejects.toThrow(/managed with GitOps/);
    expect(fleet.patches).toHaveLength(0);
  });

  it('fails clearly when another writer wins a race', async () => {
    fakeFleet({ overwriteAfterPatch: 'https://cloud.activepieces.com/api/v1/webhooks/FLOW2' });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: '', settleMs: 0 })).rejects.toThrow(/at the same time/);
  });

  it('other Fleet errors still fail the enable', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue({ response: { status: 500, body: { message: 'Fleet is down' } } });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: '', settleMs: 0 })).rejects.toThrow(/Fleet is down|500/);
  });

  it('unregister removes only the URL this flow registered', async () => {
    const own = fakeFleet({ destinationUrl: flowUrl, enabled: true });
    expect(await fleetActivitiesWebhook.unregister({ auth, webhookUrl: flowUrl, registeredUrl: flowUrl })).toBe('removed');
    expect(own.state).toEqual({ destinationUrl: '', enabled: false });
    vi.restoreAllMocks();
    const changed = fakeFleet({ destinationUrl: 'https://siem.example.com/x', enabled: true });
    expect(await fleetActivitiesWebhook.unregister({ auth, webhookUrl: flowUrl, registeredUrl: flowUrl })).toBe('left_in_place');
    expect(changed.patches).toHaveLength(0);
  });

  it('unregister does nothing for the test URL or a manual setup', async () => {
    const fleet = fakeFleet({ destinationUrl: flowUrl, enabled: true });
    expect(await fleetActivitiesWebhook.unregister({ auth, webhookUrl: testUrl, registeredUrl: flowUrl })).toBe('nothing_to_remove');
    expect(await fleetActivitiesWebhook.unregister({ auth, webhookUrl: flowUrl, registeredUrl: null })).toBe('nothing_to_remove');
    expect(fleet.patches).toHaveLength(0);
  });
});

describe('instant trigger on/off wiring', () => {
  afterEach(() => vi.restoreAllMocks());
  const key = 'fleet_activities_webhook_url';

  function memoryStore({ initial }: { initial: Record<string, unknown> }): Store & { size: () => number } {
    const data = new Map<string, string>(Object.entries(initial).map(([k, value]) => [k, JSON.stringify(value)]));
    return {
      async put<T>(k: string, value: T): Promise<T> { data.set(k, JSON.stringify(value)); return value; },
      async get<T>(k: string): Promise<T | null> { const raw = data.get(k); if (raw === undefined) return null; const parsed: T = JSON.parse(raw); return parsed; },
      async delete(k: string): Promise<void> { data.delete(k); },
      size: () => data.size,
    };
  }

  it('stores the registered URL on enable and removes it on a real turn-off', async () => {
    const fleet = fakeFleet({});
    const store = memoryStore({ initial: {} });
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: flowUrl, store, settleMs: 0 });
    const secret = await store.get<string>('fleet_activities_webhook_secret');
    expect(secret).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(await store.get(key)).toBe(`${flowUrl}?secret=${secret}`);
    expect(fleet.state).toEqual({ destinationUrl: `${flowUrl}?secret=${secret}`, enabled: true });
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: flowUrl, store, settleMs: 0 });
    expect(await store.get<string>('fleet_activities_webhook_secret')).toBe(secret);
    expect(fleet.patches).toHaveLength(1);
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: undefined, store });
    expect(store.size()).toBe(0);
    expect(fleet.state).toEqual({ destinationUrl: '', enabled: false });
  });

  it('a same-input republish leaves the Fleet webhook in place', async () => {
    const fleet = fakeFleet({ destinationUrl: flowUrl, enabled: true });
    const store = memoryStore({ initial: { [key]: flowUrl } });
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: true, store });
    expect(fleet.patches).toHaveLength(0);
    expect(store.size()).toBe(1);
  });

  it('a same-input republish makes no Fleet call on turn-on, so a slow Fleet cannot fail it', async () => {
    fakeFleet({ destinationUrl: flowUrl, enabled: true });
    const spy = vi.mocked(httpClient.sendRequest);
    spy.mockClear();
    const store = memoryStore({ initial: { [key]: flowUrl, fleet_activities_webhook_secret: 'k' } });
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: flowUrl, isRepublish: true, store });
    expect(spy).not.toHaveBeenCalled();
  });

  it('a publish that changes the trigger input clears Fleet, then the new version registers the same URL and secret again', async () => {
    const registered = `${flowUrl}?secret=old`;
    const fleet = fakeFleet({ destinationUrl: registered, enabled: true });
    const store = memoryStore({ initial: { [key]: registered, fleet_activities_webhook_secret: 'old', fleet_activities_webhook_server: 'https://fleet.example.com' } });
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: false, store });
    expect(fleet.state).toEqual({ destinationUrl: '', enabled: false });
    expect(await store.get('fleet_activities_webhook_secret')).toBe('old');
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: flowUrl, store, settleMs: 0 });
    expect(fleet.state).toEqual({ destinationUrl: registered, enabled: true });
    expect(await store.get(key)).toBe(registered);
  });

  it('a changed publish with a token that can no longer edit Fleet leaves the URL and keeps the secret for the new version', async () => {
    const registered = `${flowUrl}?secret=old`;
    const fleet = fakeFleet({ destinationUrl: registered, enabled: true, forbidPatch: true });
    const store = memoryStore({ initial: { [key]: registered, fleet_activities_webhook_secret: 'old', fleet_activities_webhook_server: 'https://fleet.example.com' } });
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: false, store });
    expect(fleet.state).toEqual({ destinationUrl: registered, enabled: true });
    expect(await store.get(key)).toBeNull();
    expect(await store.get('fleet_activities_webhook_secret')).toBe('old');
  });

  it('turning the flow off waits the normal 25 s for Fleet, while turn-on calls give up after 5 s', async () => {
    fakeFleet({ destinationUrl: flowUrl, enabled: true });
    const spy = vi.mocked(httpClient.sendRequest);
    await fleetActivitiesWebhook.unregister({ auth, webhookUrl: flowUrl, registeredUrl: flowUrl });
    expect(spy.mock.calls.length).toBeGreaterThan(0);
    expect(spy.mock.calls.every(([request]) => request.timeout === 25000)).toBe(true);
  });

  it('a /config call that times out says how long it waited', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k', settleMs: 0 })).rejects.toThrow('Fleet did not answer within 5 seconds.');
  });

  it('swapping the Instant trigger for another trigger and publishing leaves Fleet clear, so another flow can take the webhook', async () => {
    const registered = `${flowUrl}?secret=old`;
    const fleet = fakeFleet({ destinationUrl: registered, enabled: true });
    const store = memoryStore({ initial: { [key]: registered, fleet_activities_webhook_secret: 'old', fleet_activities_webhook_server: 'https://fleet.example.com' } });
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: false, store });
    expect(fleet.state).toEqual({ destinationUrl: '', enabled: false });
    const otherFlow = 'https://ap.example.com/api/v1/webhooks/other-flow';
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: otherFlow, store: memoryStore({ initial: {} }), settleMs: 0 });
    expect(fleet.state.destinationUrl.startsWith(`${otherFlow}?secret=`)).toBe(true);
  });

  it('under GitOps a changed-input publish also reuses the kept URL', async () => {
    const registered = `${flowUrl}?secret=k`;
    const fleet = fakeFleet({ destinationUrl: registered, enabled: true, gitops: true });
    const store = memoryStore({ initial: { [key]: registered, fleet_activities_webhook_secret: 'k' } });
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: false, store });
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: flowUrl, store });
    expect(fleet.patches).toHaveLength(0);
    expect(await store.get(key)).toBe(registered);
  });

  it('turning the flow off under GitOps keeps the URL and secret, and turning it on reuses them', async () => {
    const registered = `${flowUrl}?secret=k`;
    const fleet = fakeFleet({ destinationUrl: registered, enabled: true, gitops: true });
    const store = memoryStore({ initial: { [key]: registered, fleet_activities_webhook_secret: 'k' } });
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: undefined, store });
    expect(store.size()).toBe(2);
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: flowUrl, store });
    expect(fleet.patches).toHaveLength(0);
    expect(await store.get('fleet_activities_webhook_secret')).toBe('k');
  });

  it('a publish that moves the flow to another Fleet server gets a new secret, so the old server can no longer start runs', async () => {
    const registered = `${flowUrl}?secret=old`;
    const fleet = fakeFleet({ destinationUrl: registered, enabled: true, gitops: true });
    const store = memoryStore({ initial: { [key]: registered, fleet_activities_webhook_secret: 'old', fleet_activities_webhook_server: 'https://old-fleet.example.com' } });
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: false, store });
    fleet.state.destinationUrl = '';
    fleet.state.enabled = false;
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: flowUrl, store }).catch(() => undefined);
    const secret = await store.get<string>('fleet_activities_webhook_secret');
    expect(secret).not.toBe('old');
    expect(await store.get('fleet_activities_webhook_server')).toBe('https://fleet.example.com');
  });

  it('the onEnable of both activity triggers rejects a nested Detail Matches value before touching Fleet', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    const store = memoryStore({ initial: {} });
    const propsValue = { activity_types: [], other_activity_types: undefined, actor: undefined, host: undefined, detail_matches: { policy_id: { id: 1 } } };
    const base = { ...createMockPollingTriggerContext<typeof newActivityTrigger.props>({ propsValue }), auth: { type: AppConnectionType.CUSTOM_AUTH, props: auth }, store, isRepublish: undefined };
    await expect(newActivityTrigger.onEnable(base)).rejects.toThrow('Detail Matches: the value for "policy_id"');
    await expect(newActivityWebhookTrigger.onEnable({ ...base, webhookUrl: flowUrl, payload: { body: {}, headers: {}, queryParams: {} } })).rejects.toThrow('Detail Matches: the value for "policy_id"');
    expect(spy).not.toHaveBeenCalled();
    expect(store.size()).toBe(0);
  });

  it('turning the flow off when the token cannot clear Fleet drops the secret, so a URL left behind no longer starts runs', async () => {
    const registered = `${flowUrl}?secret=old`;
    fakeFleet({ destinationUrl: registered, enabled: true, forbidGet: true });
    const store = memoryStore({ initial: { [key]: registered, fleet_activities_webhook_secret: 'old', fleet_activities_webhook_server: 'https://fleet.example.com' } });
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: undefined, store });
    expect(store.size()).toBe(0);
  });

  it('the same Fleet server spelled with its API path keeps the secret', async () => {
    const registered = `${flowUrl}?secret=k`;
    const fleet = fakeFleet({ destinationUrl: registered, enabled: true });
    const store = memoryStore({ initial: { [key]: registered, fleet_activities_webhook_secret: 'k', fleet_activities_webhook_server: 'https://fleet.example.com' } });
    await newActivityWebhook.enableWebhook({ auth: { ...auth, serverUrl: 'https://fleet.example.com/api/v1/fleet/' }, webhookUrl: flowUrl, store });
    expect(await store.get('fleet_activities_webhook_secret')).toBe('k');
    expect(fleet.patches).toHaveLength(0);
  });

  it('turning the flow off or deleting it still removes the URL', async () => {
    const registered = `${flowUrl}?secret=k`;
    const fleet = fakeFleet({ destinationUrl: registered, enabled: true });
    const store = memoryStore({ initial: { [key]: registered, fleet_activities_webhook_secret: 'k' } });
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: undefined, store });
    expect(fleet.state).toEqual({ destinationUrl: '', enabled: false });
    expect(store.size()).toBe(0);
  });

  it('a URL on the same host but another port is not called an Activepieces flow', async () => {
    fakeFleet({ destinationUrl: 'https://cloud.activepieces.com:8443/webhooks/ingest', enabled: true });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k', settleMs: 0 })).rejects.toThrow('Fleet already sends activities to cloud.activepieces.com:8443');
  });

  it('a republish under GitOps reuses its own URL instead of failing', async () => {
    const fleet = fakeFleet({ destinationUrl: `${flowUrl}?secret=k`, enabled: true, gitops: true });
    expect((await fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k', settleMs: 0 })).outcome).toBe('reused');
    expect(fleet.patches).toHaveLength(0);
  });

  it('a failed check after a successful write still turns the flow on', async () => {
    let gets = 0;
    const patches: unknown[] = [];
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      if (request.method === HttpMethod.PATCH) {
        patches.push(request.body);
        return { status: 200, headers: {}, body: {} };
      }
      gets += 1;
      if (gets > 1) return Promise.reject({ response: { status: 502, body: { message: 'bad gateway' } } });
      return { status: 200, headers: {}, body: { webhook_settings: { activities_webhook: { enable_activities_webhook: false, destination_url: '' } } } };
    });
    const store = memoryStore({ initial: {} });
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: flowUrl, store, settleMs: 0 });
    expect(patches).toHaveLength(1);
    expect(await store.get<string>(key)).toMatch(/\?secret=/);
  });

  it('treats its own URL as its own after the instance URL changes scheme, port or host case', () => {
    for (const url of ['http://cloud.activepieces.com/api/v1/webhooks/FLOW1?secret=a', 'https://cloud.activepieces.com:443/api/v1/webhooks/FLOW1', 'https://CLOUD.activepieces.com/api/v1/webhooks/FLOW1/']) {
      expect(fleetActivitiesWebhook.belongsToFlow({ url, webhookUrl: flowUrl })).toBe(true);
    }
    expect(fleetActivitiesWebhook.belongsToFlow({ url: 'https://cloud.activepieces.com/api/v1/webhooks/flow1', webhookUrl: flowUrl })).toBe(false);
  });

  it('a second flow that writes after the first one is caught by the delayed check-back', async () => {
    const other = 'https://cloud.activepieces.com/api/v1/webhooks/FLOW2';
    const state = { destinationUrl: '', enabled: false };
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      if (request.method === HttpMethod.PATCH) {
        state.destinationUrl = readHook(request.body).destinationUrl;
        state.enabled = true;
        setTimeout(() => { state.destinationUrl = other; }, 5);
        return { status: 200, headers: {}, body: {} };
      }
      return { status: 200, headers: {}, body: { webhook_settings: { activities_webhook: { enable_activities_webhook: state.enabled, destination_url: state.destinationUrl } } } };
    });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k', settleMs: 20 })).rejects.toThrow(/at the same time/);
  });

  it('turning off does not fail when Fleet answers 404, and says nothing about a URL that is not valid', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue({ response: { status: 404, body: { message: 'not found' } } });
    expect(await fleetActivitiesWebhook.unregister({ auth, webhookUrl: flowUrl, registeredUrl: flowUrl })).toBe('left_in_place');
    vi.restoreAllMocks();
    fakeFleet({ destinationUrl: 'not a url', enabled: true });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k', settleMs: 0 })).rejects.toThrow('Fleet already sends activities to an address that is not a valid URL, and Fleet allows only one URL.');
  });

  it('unregister leaves the URL in place without admin rights or under GitOps', async () => {
    for (const [options, expected] of [[{ forbidGet: true }, 'left_in_place'], [{ gitops: true }, 'kept_by_gitops']] as const) {
      const fleet = fakeFleet({ destinationUrl: flowUrl, enabled: true, ...options });
      expect(await fleetActivitiesWebhook.unregister({ auth, webhookUrl: flowUrl, registeredUrl: flowUrl })).toBe(expected);
      expect(fleet.patches).toHaveLength(0);
      vi.restoreAllMocks();
    }
  });

  it('a failed removal is reported and keeps the record, so a later enable reuses the URL', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue({ response: { status: 500, body: { message: 'Fleet is down' } } });
    const store = memoryStore({ initial: { [key]: flowUrl } });
    await expect(newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: undefined, store })).rejects.toThrow();
    expect(store.size()).toBe(1);
  });

  it('without admin rights enabling fails, and the builder test URL changes nothing', async () => {
    fakeFleet({ forbidGet: true });
    const store = memoryStore({ initial: {} });
    await expect(newActivityWebhook.enableWebhook({ auth, webhookUrl: flowUrl, store })).rejects.toThrow(/global admin/);
    expect(await store.get(key)).toBeNull();
    vi.restoreAllMocks();
    const fleet = fakeFleet({});
    const kept = memoryStore({ initial: { [key]: flowUrl } });
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: testUrl, store: kept });
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: testUrl, isRepublish: undefined, store: kept });
    expect(kept.size()).toBe(1);
    expect(fleet.patches).toHaveLength(0);
  });

  it('treats the /sync variant of this flow URL as its own', () => {
    expect(fleetActivitiesWebhook.belongsToFlow({ url: `${flowUrl}/sync`, webhookUrl: flowUrl })).toBe(true);
  });

  it('treats the /draft and /draft/sync variants of this flow URL as its own', () => {
    expect(fleetActivitiesWebhook.belongsToFlow({ url: `${flowUrl}/draft`, webhookUrl: flowUrl })).toBe(true);
    expect(fleetActivitiesWebhook.belongsToFlow({ url: `${flowUrl}/draft/sync`, webhookUrl: flowUrl })).toBe(true);
  });
});
