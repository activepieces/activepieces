import { HttpError, HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { Store } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fleetVulnerableSoftware } from '../src/lib/actions/list-vulnerabilities';
import { policyFailingPolling } from '../src/lib/triggers/policy-failed';

const auth = { serverUrl: 'https://fleet.example.com', apiToken: 'tok' };
const POLICY_ID = 7;

function memoryStore(): Store {
  const data = new Map<string, string>();
  return {
    async put<T>(key: string, value: T): Promise<T> { data.set(key, JSON.stringify(value)); return value; },
    async get<T>(key: string): Promise<T | null> { const raw = data.get(key); if (raw === undefined) return null; const parsed: T = JSON.parse(raw); return parsed; },
    async delete(key: string): Promise<void> { data.delete(key); },
  };
}

function fakeFleet({ failing, policyName = 'Disk encryption', ignoreAfter = false }: { failing: Set<number>; policyName?: string | null; ignoreAfter?: boolean }) {
  return async (req: HttpRequest) => {
    expect(req.method).toBe(HttpMethod.GET);
    if (req.url.endsWith(`/policies/${POLICY_ID}`)) {
      if (policyName === null) {
        throw new HttpError({}, { status: 404, responseBody: { message: 'not found' } });
      }
      return { status: 200, headers: {}, body: { policy: { id: POLICY_ID, name: policyName } } };
    }
    expect(req.url).toBe('https://fleet.example.com/api/v1/fleet/hosts');
    expect(req.queryParams).toMatchObject({ policy_id: String(POLICY_ID), policy_response: 'failing', order_key: 'id' });
    const perPage = Number(req.queryParams?.['per_page']);
    const desc = req.queryParams?.['order_direction'] === 'desc';
    const after = ignoreAfter ? 0 : Number(req.queryParams?.['after'] ?? 0);
    const sorted = [...failing].sort((x, y) => (desc ? y - x : x - y));
    const rows = sorted.filter((id) => desc || id > after).slice(0, perPage);
    return { status: 200, headers: {}, body: { hosts: rows.map((id) => ({ id, hostname: `host-${id}`, platform: 'ubuntu', status: 'online' })) } };
  };
}

function range({ from, to }: { from: number; to: number }): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

function poll({ store }: { store: Store }) {
  return policyFailingPolling.pollFailingHosts({ auth, store, policyId: POLICY_ID, deadline: Date.now() + 60000 });
}

async function storedIds({ store }: { store: Store }): Promise<number[]> {
  const value = await store.get<{ ids: string }>(policyFailingPolling.STATE_KEY);
  return value === null ? [] : policyFailingPolling.decodeIds(value.ids) ?? [];
}

async function storedCursor({ store }: { store: Store }): Promise<number | undefined> {
  const value = await store.get<{ cursor: number }>(policyFailingPolling.STATE_KEY);
  return value?.cursor;
}

async function firedIds({ store }: { store: Store }): Promise<number[]> {
  return (await poll({ store })).map((event) => event.host.id ?? -1);
}

describe('policy failing on host trigger', () => {
  afterEach(() => vi.restoreAllMocks());

  it('multi-poll: baseline, new failure fires once, pass then fail fires again, republish keeps state', async () => {
    const failing = new Set<number>([1, 2]);
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();

    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    expect(await store.get(policyFailingPolling.STATE_KEY)).toEqual({ policyId: POLICY_ID, cursor: 0, ids: '1,1' });

    expect(await poll({ store })).toEqual([]);

    failing.add(3);
    const fired = await poll({ store });
    expect(fired).toHaveLength(1);
    expect(fired[0]).toMatchObject({ policy_id: POLICY_ID, policy_name: 'Disk encryption', host: { id: 3, hostname: 'host-3', display_name: 'host-3' } });

    expect(await poll({ store })).toEqual([]);

    failing.delete(2);
    expect(await poll({ store })).toEqual([]);
    failing.add(2);
    expect(await firedIds({ store })).toEqual([2]);

    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: true });
    expect(await poll({ store })).toEqual([]);

    failing.add(4);
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: true });
    expect(await firedIds({ store })).toEqual([4]);
  });

  it('2,500 hosts failing in a burst all fire once within a few polls, then nothing', async () => {
    const failing = new Set<number>();
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    range({ from: 1, to: 2500 }).forEach((id) => failing.add(id));
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      seen.push(...(await firedIds({ store })));
    }
    expect(seen).toEqual(range({ from: 1, to: 2500 }));
  });

  it('with more than 2,000 failing, the baseline is exact and a host failing above 2,000 fires on the next sweep', async () => {
    const failing = new Set<number>(range({ from: 1, to: 2300 }));
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    expect(await storedIds({ store })).toEqual(range({ from: 1, to: 2300 }));
    expect(await storedCursor({ store })).toBe(0);
    expect(await poll({ store })).toEqual([]);
    expect(await storedCursor({ store })).toBe(2000);
    failing.add(2400);
    failing.add(50000);
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) {
      seen.push(...(await firedIds({ store })));
    }
    expect(seen).toEqual([2400, 50000]);
  });

  it('prop change: hosts that start failing right after a large re-baseline all fire once', async () => {
    const failing = new Set<number>(range({ from: 1, to: 5000 }).filter((id) => id < 2052 || id > 2061));
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();
    await store.put(policyFailingPolling.STATE_KEY, { policyId: 99, cursor: 1234, ids: policyFailingPolling.encodeIds([1, 2]) });
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: false });
    const late = range({ from: 2052, to: 2061 });
    late.forEach((id) => failing.add(id));
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) {
      seen.push(...(await firedIds({ store })));
    }
    expect(seen).toEqual(late);
  });

  it('each poll makes at most 4 host requests of 500; the baseline reads every page up to the cap', async () => {
    const failing = new Set<number>(range({ from: 1, to: 9000 }));
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    expect(spy).toHaveBeenCalledTimes(19);
    expect(spy.mock.calls[1][0].queryParams).toMatchObject({ after: '500', per_page: '500', order_direction: 'asc' });
    spy.mockClear();
    await poll({ store });
    expect(spy).toHaveBeenCalledTimes(4);
  });

  it('passing again is only dropped once a sweep covers that id, then a new failure fires', async () => {
    const failing = new Set<number>(range({ from: 1, to: 2600 }));
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    expect(await poll({ store })).toEqual([]);
    expect(await storedCursor({ store })).toBe(2000);
    failing.delete(1500);
    failing.delete(2500);
    expect(await poll({ store })).toEqual([]);
    expect(await storedIds({ store })).toContain(1500);
    expect(await storedIds({ store })).not.toContain(2500);
    expect(await poll({ store })).toEqual([]);
    expect(await storedIds({ store })).not.toContain(1500);
    failing.add(2500);
    failing.add(1500);
    const seen: number[] = [];
    for (let i = 0; i < 2; i++) {
      seen.push(...(await firedIds({ store })));
    }
    expect(seen.sort((x, y) => x - y)).toEqual([1500, 2500]);
  });

  it('more than 50,000 failing: hosts above the cap never re-fire, and fire once when room frees up', async () => {
    const failing = new Set<number>(range({ from: 1, to: 50010 }));
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    expect((await storedIds({ store })).length).toBe(50000);
    expect(JSON.stringify(await store.get(policyFailingPolling.STATE_KEY)).length).toBeLessThan(512 * 1024);
    const seen: number[] = [];
    for (let i = 0; i < 60; i++) {
      seen.push(...(await firedIds({ store })));
    }
    expect(seen).toEqual([]);
    range({ from: 1, to: 20 }).forEach((id) => failing.delete(id));
    for (let i = 0; i < 60; i++) {
      seen.push(...(await firedIds({ store })));
    }
    expect(seen).toEqual(range({ from: 50001, to: 50010 }));
  }, 120000);

  it('ids round-trip through the compact encoding, and 50,000 sparse ids stay under the store limit', () => {
    const ids = Array.from({ length: 50000 }, (_, i) => 1000000 + i * 997);
    const encoded = policyFailingPolling.encodeIds(ids);
    expect(policyFailingPolling.decodeIds(encoded)).toEqual(ids);
    expect(encoded.length).toBeLessThan(512 * 1024);
    expect(policyFailingPolling.decodeIds('')).toEqual([]);
    expect(policyFailingPolling.decodeIds('1,x!')).toBeNull();
  });

  it('a host deleted between polls just leaves the set without firing anything', async () => {
    const failing = new Set<number>([1, 2, 3]);
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    failing.delete(2);
    expect(await poll({ store })).toEqual([]);
    expect(await storedIds({ store })).toEqual([1, 3]);
  });

  it('a changed-input publish (isRepublish false) re-baselines without firing', async () => {
    const failing = new Set<number>([1]);
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    failing.add(5);
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: false });
    expect(await poll({ store })).toEqual([]);
  });

  it('state for another policy (prop change) is ignored and re-baselined', async () => {
    const failing = new Set<number>([1, 2]);
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();
    await store.put(policyFailingPolling.STATE_KEY, { policyId: 99, cursor: 0, ids: '' });
    expect(await poll({ store })).toEqual([]);
    expect(await storedIds({ store })).toEqual([1, 2]);
  });

  it('several new hosts fire one event each, oldest id first, with null name if the policy is gone', async () => {
    const failing = new Set<number>();
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing, policyName: null }));
    const store = memoryStore();
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    [9, 3, 6].forEach((id) => failing.add(id));
    const fired = await poll({ store });
    expect(fired.map((event) => event.host.id)).toEqual([3, 6, 9]);
    expect(fired.every((event) => event.policy_name === null)).toBe(true);
  });

  it('the stored set never grows past 50,000: new hosts above the cap are not admitted', () => {
    const ids = range({ from: 1, to: 50000 });
    const hosts = [60001, 60002].map((id) => ({ ...fleetHostsSample(), id }));
    const result = policyFailingPolling.applySweepChunk({ state: { policyId: POLICY_ID, hostIds: ids, cursor: 60000 }, chunk: { afterId: 60000, hosts, reachedEnd: true } });
    expect(result.newlyFailing).toEqual([]);
    expect(result.state.hostIds).toHaveLength(50000);
  });

  it.each([429, 500])('HTTP %i keeps the stored state and cursor', async (status) => {
    const failing = new Set<number>(range({ from: 1, to: 2300 }));
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    const before = await store.get(policyFailingPolling.STATE_KEY);
    spy.mockRejectedValue(new HttpError({}, { status, responseBody: { message: 'busy' } }));
    await expect(poll({ store })).rejects.toThrow();
    expect(await store.get(policyFailingPolling.STATE_KEY)).toEqual(before);
  });

  it('a server that ignores the after cursor fails loudly instead of looping', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing: new Set(range({ from: 1, to: 1200 })), ignoreAfter: true }));
    const store = memoryStore();
    await expect(policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined })).rejects.toThrow('ignored the "after" host cursor');
  });

  it('test() returns the newest failing hosts first', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing: new Set(range({ from: 1, to: 40 })) }));
    const out = await policyFailingPolling.sampleNewestFailing({ auth, policyId: POLICY_ID });
    expect(out.map((event) => event.host.id)).toEqual([40, 39, 38, 37, 36]);
    expect(spy.mock.calls[0][0].queryParams).toMatchObject({ order_direction: 'desc', per_page: '5' });
  });

  it('a failing policy-name lookup does not lose newly failing hosts: the next poll fires them', async () => {
    const failing = new Set<number>([1]);
    const healthy = fakeFleet({ failing });
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(healthy);
    const store = memoryStore();
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    const before = await store.get(policyFailingPolling.STATE_KEY);
    failing.add(5);
    spy.mockImplementation(async (req) => {
      if (req.url.endsWith(`/policies/${POLICY_ID}`)) {
        throw new HttpError({}, { status: 503, responseBody: { message: 'unavailable' } });
      }
      return healthy(req);
    });
    await expect(poll({ store })).rejects.toThrow();
    expect(await store.get(policyFailingPolling.STATE_KEY)).toEqual(before);
    spy.mockImplementation(healthy);
    const fired = await poll({ store });
    expect(fired).toEqual([expect.objectContaining({ policy_id: POLICY_ID, policy_name: 'Disk encryption', host: expect.objectContaining({ id: 5 }) })]);
    expect(await poll({ store })).toEqual([]);
  });

  it('a poll with nothing new does not look up the policy name', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing: new Set([1, 2]) }));
    const store = memoryStore();
    await policyFailingPolling.enableState({ auth, store, policyId: POLICY_ID, isRepublish: undefined });
    expect(await poll({ store })).toEqual([]);
    expect(spy.mock.calls.some((call) => call[0].url.endsWith(`/policies/${POLICY_ID}`))).toBe(false);
  });

  it('test() hook: reads a mapped policy ID, returns up to 5 newest failing hosts with the policy name, and [] when none fail', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing: new Set(range({ from: 1, to: 8 })) }));
    const out = await policyFailingPolling.runTest({ auth, policy: String(POLICY_ID) });
    expect(out.map((event) => event.host.id)).toEqual([8, 7, 6, 5, 4]);
    expect(out.every((event) => event.policy_id === POLICY_ID && event.policy_name === 'Disk encryption')).toBe(true);
    vi.restoreAllMocks();
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing: new Set() }));
    expect(await policyFailingPolling.runTest({ auth, policy: POLICY_ID })).toEqual([]);
    expect(spy.mock.calls.some((call) => call[0].url.endsWith(`/policies/${POLICY_ID}`))).toBe(false);
    await expect(policyFailingPolling.runTest({ auth, policy: null })).rejects.toThrow('Policy is required');
  });

  it('run() hook: reads the policy prop and polls against the stored baseline', async () => {
    const failing = new Set<number>([1]);
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ failing }));
    const store = memoryStore();
    expect(await policyFailingPolling.runPoll({ auth, store, policy: String(POLICY_ID) })).toEqual([]);
    failing.add(3);
    expect((await policyFailingPolling.runPoll({ auth, store, policy: POLICY_ID })).map((event) => event.host.id)).toEqual([3]);
    await expect(policyFailingPolling.runPoll({ auth, store, policy: '' })).rejects.toThrow('Policy is required');
  });

  it('rejects a missing policy', () => {
    expect(() => policyFailingPolling.readPolicyId(undefined)).toThrow('Policy is required');
  });
});

describe('list vulnerable software', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends vulnerable=true with Premium filters and maps CVE strings and objects', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: {
        meta: { has_next_results: true },
        software_titles: [
          {
            id: 2,
            name: 'bsdutils',
            source: 'deb_packages',
            hosts_count: 6,
            versions_count: 2,
            versions: [
              { id: 49, version: '2.39', vulnerabilities: ['CVE-2026-2', 'CVE-2026-1'] },
              { id: 50, version: '2.40', vulnerabilities: null },
              { id: 51, version: '2.41', vulnerabilities: [{ cve: 'CVE-2026-1', cvss_score: 7.1, epss_probability: 0.2, cisa_known_exploit: true }] },
            ],
          },
        ],
      },
    });
    const result = await fleetVulnerableSoftware.listVulnerableSoftware({ auth, limit: 1, query: { min_cvss_score: 7, exploit: 'true', query: undefined } });
    expect(spy.mock.calls[0][0].url).toBe('https://fleet.example.com/api/v1/fleet/software/titles');
    expect(spy.mock.calls[0][0].queryParams).toEqual({ vulnerable: 'true', min_cvss_score: '7', exploit: 'true', page: '0', per_page: '1', order_key: 'hosts_count', order_direction: 'desc' });
    expect(result.has_more).toBe(true);
    expect(result.count).toBe(1);
    expect(result.software[0].versions.map((version) => version.cves)).toEqual([['CVE-2026-2', 'CVE-2026-1'], [], ['CVE-2026-1']]);
    expect(result.software[0].vulnerabilities).toEqual(['CVE-2026-1', 'CVE-2026-2']);
    expect(Object.keys(result.software[0])).not.toContain('cvss_score');
  });

  it('validates the CVSS score', () => {
    expect(fleetVulnerableSoftware.readCvssScore(undefined)).toBeUndefined();
    expect(fleetVulnerableSoftware.readCvssScore(9.5)).toBe(9.5);
    expect(() => fleetVulnerableSoftware.readCvssScore(11)).toThrow('0 to 10');
  });
});

function fleetHostsSample() {
  return {
    hostname: null, display_name: null, computer_name: null, platform: null, os_version: null, status: null, hardware_serial: null, hardware_model: null,
    uuid: null, primary_ip: null, primary_mac: null, public_ip: null, osquery_version: null, fleet_id: null, fleet_name: null, last_enrolled_at: null, seen_time: null,
    issues_failing_policies_count: null,
  };
}
