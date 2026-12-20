import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { vapiAuth } from '../auth';
import { vapiApi, vapiUtils } from '../common/vapi-api';
import { vapiOutputSchemas } from '../common/output-schemas';

const STATE_KEY = 'vapi_call_ended_state';
const MAX_EMITTED_IDS = 5000;
const LOOKBACK_MS = 10 * 60 * 1000;
const PAGE_SIZE = 100;
const TIED_WINDOW_LIMIT = 1000;
const MAX_REQUESTS = 20;
const MAX_TIED_PAGES = 10;
const REPUBLISH_GAP_MS = 60_000;

function endedAtMs(call: Record<string, unknown>): number | null {
  if (call['status'] !== 'ended' || typeof call['endedAt'] !== 'string') {
    return null;
  }
  const parsed = Date.parse(call['endedAt']);
  return Number.isNaN(parsed) ? null : parsed;
}

function selectNewCalls({
  calls,
  state,
  pollStartedAt,
  reachedUntil = pollStartedAt,
}: {
  calls: Record<string, unknown>[];
  state: CallEndedState;
  pollStartedAt: number;
  reachedUntil?: number;
}): { emit: Record<string, unknown>[]; nextState: CallEndedState } {
  const windowStart = state.lastPollAt - LOOKBACK_MS;
  const floor = Math.max(windowStart, state.enabledAt);
  const emitted = new Map<string, number>();
  for (const entry of state.emitted) {
    if (entry.endedAt >= windowStart) {
      emitted.set(entry.id, entry.endedAt);
    }
  }
  const fresh: { call: Record<string, unknown>; endedAt: number; id: string }[] = [];
  for (const call of calls) {
    const id = call['id'];
    const endedAt = endedAtMs(call);
    if (typeof id !== 'string' || endedAt === null || endedAt < floor || emitted.has(id)) {
      continue;
    }
    emitted.set(id, endedAt);
    fresh.push({ call, endedAt, id });
  }
  fresh.sort((a, b) => a.endedAt - b.endedAt);
  const finished = reachedUntil >= pollStartedAt;
  const nextLastPollAt = finished ? pollStartedAt : state.lastPollAt;
  const nextWindowStart = nextLastPollAt - LOOKBACK_MS;
  const nextEmitted = [...emitted.entries()]
    .filter(([, endedAt]) => endedAt >= nextWindowStart)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_EMITTED_IDS)
    .map(([id, endedAt]) => ({ id, endedAt }));
  return {
    emit: fresh.map((item) => item.call),
    nextState: finished
      ? { enabledAt: state.enabledAt, lastPollAt: nextLastPollAt, emitted: nextEmitted }
      : { enabledAt: state.enabledAt, lastPollAt: nextLastPollAt, resumeFrom: reachedUntil, emitted: nextEmitted },
  };
}

async function fetchWindow({
  apiKey,
  from,
  to,
  limit,
  createdBefore,
}: {
  apiKey: string;
  from: number;
  to: number;
  limit: number;
  createdBefore?: string;
}): Promise<Record<string, unknown>[]> {
  const response = await vapiApi.request<unknown>({
    apiKey,
    method: HttpMethod.GET,
    path: '/call',
    operation: 'list calls',
    query: {
      updatedAtGe: new Date(from).toISOString(),
      updatedAtLe: new Date(to).toISOString(),
      limit,
      ...(createdBefore ? { createdAtLe: createdBefore } : {}),
    },
  });
  return vapiUtils.asArray(response);
}

async function fetchTiedWindow({
  apiKey,
  from,
  to,
}: {
  apiKey: string;
  from: number;
  to: number;
}): Promise<{ calls: Record<string, unknown>[]; requests: number }> {
  const byId = new Map<string, Record<string, unknown>>();
  let createdBefore: string | undefined;
  let requests = 0;
  while (requests < MAX_TIED_PAGES) {
    requests++;
    const page = await fetchWindow({ apiKey, from, to, limit: TIED_WINDOW_LIMIT, createdBefore });
    const sizeBefore = byId.size;
    for (const call of page) {
      const id = call['id'];
      if (typeof id === 'string' && !byId.has(id)) {
        byId.set(id, call);
      }
    }
    const oldest = page
      .map((call) => call['createdAt'])
      .filter((value): value is string => typeof value === 'string')
      .sort()[0];
    if (page.length < TIED_WINDOW_LIMIT || byId.size === sizeBefore || oldest === undefined) {
      return { calls: [...byId.values()], requests };
    }
    createdBefore = oldest;
  }
  throw new Error(
    `Vapi returned more than ${MAX_TIED_PAGES * TIED_WINDOW_LIMIT} calls updated in the same millisecond; the Call Ended trigger cannot read them all.`
  );
}

async function fetchCallsUpdatedSince({
  apiKey,
  since,
  until,
}: {
  apiKey: string;
  since: number;
  until: number;
}): Promise<{ calls: Record<string, unknown>[]; reachedUntil: number }> {
  const byId = new Map<string, Record<string, unknown>>();
  const pending: { from: number; to: number }[] = [{ from: since, to: until }];
  let requests = 0;
  let windowsRead = 0;
  while (pending.length > 0) {
    const window = pending[pending.length - 1];
    if (requests >= MAX_REQUESTS && windowsRead > 0) {
      return { calls: [...byId.values()], reachedUntil: window.from };
    }
    pending.pop();
    requests++;
    let calls = await fetchWindow({ apiKey, from: window.from, to: window.to, limit: PAGE_SIZE });
    if (calls.length >= PAGE_SIZE && window.to - window.from < 2) {
      const tied = await fetchTiedWindow({ apiKey, from: window.from, to: window.to });
      requests += tied.requests;
      calls = tied.calls;
    }
    if (calls.length >= PAGE_SIZE && window.to - window.from >= 2) {
      const middle = Math.floor((window.from + window.to) / 2);
      pending.push({ from: middle + 1, to: window.to }, { from: window.from, to: middle });
      continue;
    }
    windowsRead++;
    for (const call of calls) {
      const id = call['id'];
      if (typeof id === 'string' && !byId.has(id)) {
        byId.set(id, vapiUtils.cleanCall(call));
      }
    }
  }
  return { calls: [...byId.values()], reachedUntil: until };
}

function isQuickReEnable({ state, now, isRepublish }: { state: CallEndedState; now: number; isRepublish: boolean | undefined }): boolean {
  return isRepublish === undefined && state.disabledAt !== undefined && now - state.disabledAt <= REPUBLISH_GAP_MS;
}

function readState(value: unknown): CallEndedState | null {
  if (!vapiUtils.isRecord(value)) {
    return null;
  }
  const enabledAt = value['enabledAt'];
  const lastPollAt = value['lastPollAt'];
  const emitted = value['emitted'];
  const resumeFrom = value['resumeFrom'];
  const disabledAt = value['disabledAt'];
  if (typeof enabledAt !== 'number' || typeof lastPollAt !== 'number' || !Array.isArray(emitted)) {
    return null;
  }
  return {
    enabledAt,
    lastPollAt,
    ...(typeof resumeFrom === 'number' ? { resumeFrom } : {}),
    ...(typeof disabledAt === 'number' ? { disabledAt } : {}),
    emitted: emitted.flatMap((entry) =>
      vapiUtils.isRecord(entry) && typeof entry['id'] === 'string' && typeof entry['endedAt'] === 'number'
        ? [{ id: entry['id'], endedAt: entry['endedAt'] }]
        : []
    ),
  };
}

export const callEnded = createTrigger({
  auth: vapiAuth,
  name: 'call_ended',
  displayName: 'Call Ended',
  description: 'Triggers when a Vapi call ends, with its transcript, summary, recording and cost.',
  classification: 'READ',
  aiMetadata: {
    description:
      'Fires once for each Vapi call that reaches status "ended" after the trigger is turned on, with the full call record (ended reason, customer, transcript, summary, recording URL, cost). Polls Vapi; calls are de-duplicated by ID.',
  },
  type: TriggerStrategy.POLLING,
  props: {},
  outputSchema: vapiOutputSchemas.call,
  sampleData: {
    id: '0c1a6b5e-1234-4c3f-9b7a-2f1e0d9c8b7a',
    type: 'outboundPhoneCall',
    status: 'ended',
    endedReason: 'customer-ended-call',
    assistantId: '5b2c7d9e-8f1a-4b3c-a2d1-0e9f8c7b6a5d',
    phoneNumberId: '9a8b7c6d-5e4f-4a3b-b2c1-d0e9f8a7b6c5',
    customer: { number: '+14155551234', name: 'Jane Doe' },
    startedAt: '2026-11-17T10:00:05.000Z',
    endedAt: '2026-11-17T10:01:02.000Z',
    cost: 0.0912,
    artifact: {
      transcript: 'AI: Hi, this is Riley from Acme.\nUser: Hi, I was calling about my order.',
      recordingUrl: 'https://storage.vapi.ai/0c1a6b5e-recording.wav',
    },
    analysis: { summary: 'The customer asked about the status of an order.', successEvaluation: 'true' },
    orgId: '1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b',
    createdAt: '2026-11-17T10:00:00.000Z',
    updatedAt: '2026-11-17T10:01:10.000Z',
  },
  async onEnable(context) {
    const now = Date.now();
    const existing = readState(await context.store.get(STATE_KEY));
    if (existing !== null && (context.isRepublish === true || isQuickReEnable({ state: existing, now, isRepublish: context.isRepublish }))) {
      await context.store.put(STATE_KEY, { enabledAt: existing.enabledAt, lastPollAt: existing.lastPollAt, ...(existing.resumeFrom !== undefined ? { resumeFrom: existing.resumeFrom } : {}), emitted: existing.emitted });
      return;
    }
    const state: CallEndedState = { enabledAt: now, lastPollAt: now, emitted: [] };
    await context.store.put(STATE_KEY, state);
  },
  async onDisable(context) {
    if (context.isRepublish === true) {
      return;
    }
    const existing = readState(await context.store.get(STATE_KEY));
    if (existing === null || context.isRepublish === false) {
      await context.store.delete(STATE_KEY);
      return;
    }
    await context.store.put(STATE_KEY, { ...existing, disabledAt: Date.now() });
  },
  async test(context) {
    const response = await vapiApi.request<unknown>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/call',
      operation: 'list calls',
      query: { limit: 50 },
    });
    return vapiUtils
      .asArray(response)
      .filter((call) => endedAtMs(call) !== null)
      .slice(0, 5)
      .map((call) => vapiUtils.cleanCall(call));
  },
  async run(context) {
    const pollStartedAt = Date.now();
    const state = readState(await context.store.get(STATE_KEY)) ?? {
      enabledAt: pollStartedAt,
      lastPollAt: pollStartedAt,
      emitted: [],
    };
    const { calls, reachedUntil } = await fetchCallsUpdatedSince({
      apiKey: context.auth.secret_text,
      since: state.resumeFrom ?? state.lastPollAt - LOOKBACK_MS,
      until: pollStartedAt,
    });
    const { emit, nextState } = selectNewCalls({ calls, state, pollStartedAt, reachedUntil });
    await context.store.put(STATE_KEY, nextState);
    return emit;
  },
});

export const callEndedInternals = { selectNewCalls, fetchCallsUpdatedSince, readState, LOOKBACK_MS };

export type CallEndedState = {
  enabledAt: number;
  lastPollAt: number;
  resumeFrom?: number;
  disabledAt?: number;
  emitted: { id: string; endedAt: number }[];
};
