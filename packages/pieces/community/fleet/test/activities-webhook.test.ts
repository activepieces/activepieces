import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fleetActivitiesWebhook } from '../src/lib/common/activities-webhook';
import { fleetClient } from '../src/lib/common/client';
import { newActivityWebhook } from '../src/lib/triggers/new-activity-webhook';
import { Store } from '@activepieces/pieces-framework';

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
  afterEach(() => vi.restoreAllMocks());

  it('registers when Fleet has no activities webhook', async () => {
    const fleet = fakeFleet({});
    expect(await fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: '' })).toEqual({ outcome: 'registered', destinationUrl: flowUrl });
    expect(fleet.state).toEqual({ destinationUrl: flowUrl, enabled: true });
  });

  it('adds the shared secret to the registered URL', async () => {
    const fleet = fakeFleet({});
    await fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'abc_1' });
    expect(fleet.state.destinationUrl).toBe(`${flowUrl}?secret=abc_1`);
  });

  it('reuses its own URL without writing', async () => {
    const fleet = fakeFleet({ destinationUrl: flowUrl, enabled: true });
    expect((await fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: '' })).outcome).toBe('reused');
    expect(fleet.patches).toHaveLength(0);
  });

  it('takes over its own URL set by hand with another secret, a trailing slash or the test path', async () => {
    for (const existing of [`${flowUrl}?secret=old`, `${flowUrl}/`, testUrl]) {
      const fleet = fakeFleet({ destinationUrl: existing, enabled: true });
      expect((await fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'new' })).outcome).toBe('registered');
      expect(fleet.state.destinationUrl).toBe(`${flowUrl}?secret=new`);
      vi.restoreAllMocks();
    }
  });

  it('refuses to replace another URL, even when that webhook is turned off', async () => {
    for (const enabled of [true, false]) {
      const fleet = fakeFleet({ destinationUrl: 'https://siem.example.com/ingest?token=x', enabled });
      await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: '' })).rejects.toThrow('Fleet already sends activities to siem.example.com, and Fleet allows only one URL. Remove it in Fleet, or use the New Activity trigger.');
      expect(fleet.patches).toHaveLength(0);
      vi.restoreAllMocks();
    }
  });

  it('does not treat another flow on the same server as its own', async () => {
    fakeFleet({ destinationUrl: 'https://cloud.activepieces.com/api/v1/webhooks/FLOW2', enabled: true });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k' })).rejects.toThrow(/^Another Activepieces flow already uses the Fleet activities webhook/);
  });

  it('never registers the builder test URL', async () => {
    const fleet = fakeFleet({});
    expect(await fleetActivitiesWebhook.register({ auth, webhookUrl: testUrl, secret: '' })).toEqual({ outcome: 'skipped_test' });
    expect(fleet.patches).toHaveLength(0);
  });

  it('refuses to turn on without admin rights or under GitOps', async () => {
    fakeFleet({ forbidGet: true });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k' })).rejects.toThrow(/needs an API token from a Fleet global admin/);
    vi.restoreAllMocks();
    fakeFleet({ forbidPatch: true });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k' })).rejects.toThrow(/needs an API token from a Fleet global admin/);
    vi.restoreAllMocks();
    const fleet = fakeFleet({ gitops: true });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: 'k' })).rejects.toThrow(/managed with GitOps/);
    expect(fleet.patches).toHaveLength(0);
  });

  it('fails clearly when another writer wins a race', async () => {
    fakeFleet({ overwriteAfterPatch: 'https://cloud.activepieces.com/api/v1/webhooks/FLOW2' });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: '' })).rejects.toThrow(/at the same time/);
  });

  it('other Fleet errors still fail the enable', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue({ response: { status: 500, body: { message: 'Fleet is down' } } });
    await expect(fleetActivitiesWebhook.register({ auth, webhookUrl: flowUrl, secret: '' })).rejects.toThrow(/Fleet is down|500/);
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
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: flowUrl, store });
    const secret = await store.get<string>('fleet_activities_webhook_secret');
    expect(secret).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(await store.get(key)).toBe(`${flowUrl}?secret=${secret}`);
    expect(fleet.state).toEqual({ destinationUrl: `${flowUrl}?secret=${secret}`, enabled: true });
    await newActivityWebhook.enableWebhook({ auth, webhookUrl: flowUrl, store });
    expect(await store.get<string>('fleet_activities_webhook_secret')).toBe(secret);
    expect(fleet.patches).toHaveLength(1);
    await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish: undefined, store });
    expect(store.size()).toBe(0);
    expect(fleet.state).toEqual({ destinationUrl: '', enabled: false });
  });

  it('a republish leaves the Fleet webhook in place', async () => {
    for (const isRepublish of [true, false]) {
      const fleet = fakeFleet({ destinationUrl: flowUrl, enabled: true });
      const store = memoryStore({ initial: { [key]: flowUrl } });
      await newActivityWebhook.disableWebhook({ auth, webhookUrl: flowUrl, isRepublish, store });
      expect(fleet.patches).toHaveLength(0);
      expect(store.size()).toBe(1);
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
});
