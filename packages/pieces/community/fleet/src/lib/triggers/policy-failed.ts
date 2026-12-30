import { HttpMethod } from '@activepieces/pieces-common';
import { createTrigger, Store, TriggerStrategy } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { FleetApiError, FleetCredentials, fleetClient, LATEST_MAJOR_VERSION } from '../common/client';
import { fleetProps } from '../common/props';
import { FleetHost, fleetHosts } from '../actions/list-hosts';

export const policyFailingHostTrigger = createTrigger({
  auth: fleetAuth,
  name: 'policy_failing_host',
  classification: 'READ',
  displayName: 'Policy Failing on Host',
  description: 'Triggers when a host starts failing a Fleet policy (checked on a schedule). Hosts that pass again and later fail again trigger again. Watches up to 50,000 failing hosts; above that, new failures do not trigger until some hosts pass.',
  aiMetadata: {
    description:
      'Fires once per host that newly fails the selected Fleet policy since the last check, polled from the policy\'s failing-host list (up to 2,000 hosts per check; larger lists are swept over several checks). Watches up to 50,000 failing hosts; above that, new failures do not fire until some hosts pass. A host fires once while it keeps failing; if it passes again and later fails again it fires again. Each payload is one host with the policy ID and name.',
  },
  type: TriggerStrategy.POLLING,
  outputSchema: {
    fields: [
      { key: 'policy_id', label: 'Policy ID', format: 'number' },
      { key: 'policy_name', label: 'Policy Name', description: 'Null if the policy could not be read, for example after it was deleted.' },
      { key: 'host', label: 'Host', children: fleetHosts.hostFields() },
    ],
  },
  props: {
    policy: fleetProps.policy({ description: 'The policy to watch. Lists global policies and, on Fleet Premium, each fleet\'s policies. Hosts report results when they next check in.' }),
  },
  sampleData: {
    policy_id: 12,
    policy_name: 'Disk encryption enabled',
    host: {
      id: 42,
      display_name: 'macbook-jane',
      hostname: 'macbook-jane.local',
      computer_name: 'macbook-jane',
      platform: 'darwin',
      os_version: 'macOS 15.2',
      status: 'online',
      hardware_serial: 'C02XYZ123',
      hardware_model: 'MacBookPro18,3',
      uuid: '1234ABCD-5678-90EF-1234-567890ABCDEF',
      primary_ip: '192.168.1.20',
      primary_mac: 'a4:83:e7:00:00:01',
      public_ip: '203.0.113.10',
      osquery_version: '5.24.1',
      fleet_id: null,
      fleet_name: null,
      last_enrolled_at: '2026-12-01T09:00:00Z',
      seen_time: '2026-12-14T10:00:00Z',
      issues_failing_policies_count: 1,
    },
  },
  async onEnable(context) {
    const policyId = readPolicyId(context.propsValue.policy);
    await enableState({ auth: context.auth.props, store: context.store, policyId, isRepublish: context.isRepublish });
  },
  async onDisable() {
    return;
  },
  async run(context) {
    return runPoll({ auth: context.auth.props, store: context.store, policy: context.propsValue.policy });
  },
  async test(context) {
    return runTest({ auth: context.auth.props, policy: context.propsValue.policy });
  },
});

export const POLICY_FAILING_STATE_KEY = 'fleet_policy_failing_hosts';

export const policyFailingPolling = {
  pollFailingHosts,
  runPoll,
  runTest,
  enableState,
  encodeIds,
  decodeIds,
  readSweepChunk,
  applySweepChunk,
  sampleNewestFailing,
  readPolicyId,
  STATE_KEY: POLICY_FAILING_STATE_KEY,
};

async function pollFailingHosts({ auth, store, policyId, deadline }: { auth: FleetCredentials; store: Store; policyId: number; deadline: number }): Promise<PolicyFailingEvent[]> {
  const previous = await readState({ store, policyId });
  if (previous === null) {
    await baselineState({ auth, store, policyId });
    return [];
  }
  const chunk = await readSweepChunk({ auth, policyId, afterId: previous.cursor, deadline, maxPages: MAX_PAGES_PER_POLL });
  const result = applySweepChunk({ state: previous, chunk });
  const policyName = result.newlyFailing.length === 0 ? null : await fetchPolicyName({ auth, policyId });
  await writeState({ store, state: result.state });
  return result.newlyFailing.map((host) => ({ policy_id: policyId, policy_name: policyName, host }));
}

async function runPoll({ auth, store, policy }: { auth: FleetCredentials; store: Store; policy: unknown }): Promise<PolicyFailingEvent[]> {
  const policyId = readPolicyId(policy);
  return pollFailingHosts({ auth, store, policyId, deadline: Date.now() + REQUEST_WINDOW_MS });
}

async function runTest({ auth, policy }: { auth: FleetCredentials; policy: unknown }): Promise<PolicyFailingEvent[]> {
  return sampleNewestFailing({ auth, policyId: readPolicyId(policy) });
}

async function sampleNewestFailing({ auth, policyId }: { auth: FleetCredentials; policyId: number }): Promise<PolicyFailingEvent[]> {
  const page = await fetchFailingPage({ auth, policyId, afterId: 0, perPage: TEST_LIMIT, direction: 'desc' });
  if (page.hosts.length === 0) {
    return [];
  }
  const policyName = await fetchPolicyName({ auth, policyId });
  return page.hosts.map((host) => ({ policy_id: policyId, policy_name: policyName, host }));
}

async function enableState({ auth, store, policyId, isRepublish }: { auth: FleetCredentials; store: Store; policyId: number; isRepublish: boolean | undefined }): Promise<void> {
  if (isRepublish === true && (await readState({ store, policyId })) !== null) {
    return;
  }
  await baselineState({ auth, store, policyId });
}

async function baselineState({ auth, store, policyId }: { auth: FleetCredentials; store: Store; policyId: number }): Promise<void> {
  const chunk = await readSweepChunk({ auth, policyId, afterId: 0, deadline: Number.POSITIVE_INFINITY, maxPages: BASELINE_MAX_PAGES });
  const hostIds = chunk.hosts.map((host) => host.id).slice(0, MAX_STORED_IDS);
  await writeState({ store, state: { policyId, hostIds, cursor: 0 } });
}

async function readSweepChunk({ auth, policyId, afterId, deadline, maxPages }: { auth: FleetCredentials; policyId: number; afterId: number; deadline: number; maxPages: number }): Promise<SweepChunk> {
  let hosts: (FleetHost & { id: number })[] = [];
  let cursor = afterId;
  for (let request = 0; request < maxPages; request++) {
    if (request > 0 && Date.now() >= deadline) {
      return { afterId, hosts, reachedEnd: false };
    }
    const page = await fetchFailingPage({ auth, policyId, afterId: cursor, perPage: PAGE_SIZE, direction: 'asc' });
    const fresh = page.hosts.filter((host): host is FleetHost & { id: number } => host.id !== null && host.id > cursor).sort((x, y) => x.id - y.id);
    if (page.rawCount === PAGE_SIZE && fresh.length === 0) {
      throw new Error('Fleet ignored the "after" host cursor, so failing hosts cannot be read past the first page. Update Fleet and try again.');
    }
    hosts = [...hosts, ...fresh];
    cursor = fresh.reduce((max, host) => Math.max(max, host.id), cursor);
    if (page.rawCount < PAGE_SIZE) {
      return { afterId, hosts, reachedEnd: true };
    }
  }
  return { afterId, hosts, reachedEnd: false };
}

function applySweepChunk({ state, chunk }: { state: SweepState; chunk: SweepChunk }): { state: SweepState; newlyFailing: (FleetHost & { id: number })[] } {
  const known = new Set(state.hostIds);
  const readIds = chunk.hosts.map((host) => host.id);
  const lastReadId = readIds.reduce((max, id) => Math.max(max, id), chunk.afterId);
  const covered = (id: number): boolean => id > chunk.afterId && (chunk.reachedEnd || id <= lastReadId);
  const readSet = new Set(readIds);
  const kept = state.hostIds.filter((id) => !covered(id) || readSet.has(id));
  const room = Math.max(0, MAX_STORED_IDS - kept.length);
  const newlyFailing = chunk.hosts.filter((host) => !known.has(host.id)).slice(0, room);
  return {
    newlyFailing,
    state: {
      policyId: state.policyId,
      hostIds: [...kept, ...newlyFailing.map((host) => host.id)].sort((x, y) => x - y),
      cursor: chunk.reachedEnd ? 0 : lastReadId,
    },
  };
}

async function fetchFailingPage({ auth, policyId, afterId, perPage, direction }: { auth: FleetCredentials; policyId: number; afterId: number; perPage: number; direction: 'asc' | 'desc' }): Promise<{ hosts: FleetHost[]; rawCount: number }> {
  const response = await fleetClient.request<unknown>({
    auth,
    method: HttpMethod.GET,
    path: '/hosts',
    queryParams: {
      policy_id: policyId,
      policy_response: 'failing',
      per_page: perPage,
      order_key: 'id',
      order_direction: direction,
      ...(afterId > 0 ? { after: afterId } : { page: 0 }),
    },
  });
  const body = response.body;
  if (!fleetClient.isRecord(body) || (body['hosts'] !== null && !Array.isArray(body['hosts']))) {
    throw new Error('Fleet returned an unexpected hosts response.');
  }
  const raw = Array.isArray(body['hosts']) ? body['hosts'].filter(fleetClient.isRecord) : [];
  const hosts = raw.map(fleetHosts.mapHost).filter((host) => host.id !== null);
  return { hosts, rawCount: raw.length };
}

async function fetchPolicyName({ auth, policyId }: { auth: FleetCredentials; policyId: number }): Promise<string | null> {
  try {
    const response = await fleetClient.withVersionFallback({
      majorVersion: LATEST_MAJOR_VERSION,
      v5: () => fleetClient.request<unknown>({ auth, method: HttpMethod.GET, path: `/policies/${policyId}` }),
      v4: () => fleetClient.request<unknown>({ auth, method: HttpMethod.GET, path: `/global/policies/${policyId}` }),
    });
    const policy = fleetClient.isRecord(response.body) ? response.body['policy'] : undefined;
    return fleetClient.isRecord(policy) ? fleetClient.readString(policy['name']) : null;
  } catch (error) {
    if (error instanceof FleetApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

async function readState({ store, policyId }: { store: Store; policyId: number }): Promise<SweepState | null> {
  const value = await store.get<unknown>(POLICY_FAILING_STATE_KEY);
  if (!fleetClient.isRecord(value) || value['policyId'] !== policyId || typeof value['ids'] !== 'string') {
    return null;
  }
  const hostIds = decodeIds(value['ids']);
  if (hostIds === null) {
    return null;
  }
  const cursor = typeof value['cursor'] === 'number' && Number.isSafeInteger(value['cursor']) && value['cursor'] > 0 ? value['cursor'] : 0;
  return { policyId, hostIds, cursor };
}

async function writeState({ store, state }: { store: Store; state: SweepState }): Promise<void> {
  await store.put(POLICY_FAILING_STATE_KEY, { policyId: state.policyId, cursor: state.cursor, ids: encodeIds(state.hostIds) });
}

function encodeIds(ids: number[]): string {
  const sorted = [...new Set(ids)].sort((x, y) => x - y);
  return sorted.map((id, index) => (index === 0 ? id : id - sorted[index - 1]).toString(36)).join(',');
}

function decodeIds(encoded: string): number[] | null {
  if (encoded.length === 0) {
    return [];
  }
  const deltas = encoded.split(',').map((part) => (/^[0-9a-z]+$/.test(part) ? parseInt(part, 36) : NaN));
  if (deltas.some((delta) => !Number.isSafeInteger(delta))) {
    return null;
  }
  const ids: number[] = [];
  let current = 0;
  for (const delta of deltas) {
    current += delta;
    ids.push(current);
  }
  return ids;
}

function readPolicyId(value: unknown): number {
  const id = fleetProps.readOptionalInteger({ value, name: 'Policy' });
  if (id === undefined || id === 0) {
    throw new Error('Policy is required. Pick the policy to watch.');
  }
  return id;
}

const PAGE_SIZE = 500;
const MAX_PAGES_PER_POLL = 4;
const MAX_STORED_IDS = 50000;
const BASELINE_MAX_PAGES = MAX_STORED_IDS / PAGE_SIZE + 1;
const REQUEST_WINDOW_MS = 30000;
const TEST_LIMIT = 5;

export type PolicyFailingEvent = {
  policy_id: number;
  policy_name: string | null;
  host: FleetHost;
};

type SweepState = {
  policyId: number;
  hostIds: number[];
  cursor: number;
};

type SweepChunk = {
  afterId: number;
  hosts: (FleetHost & { id: number })[];
  reachedEnd: boolean;
};
