import { HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, Store } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newEvent as trigger } from '../src/lib/triggers/new-event';

type VendorEvent = {
  kind: string;
  id: string;
  status: string;
  summary: string;
  description?: string;
  location?: string;
  created: string;
  updated: string;
  eventType: string;
  start: { dateTime: string };
  end: { dateTime: string };
};

const google: { version: number; changes: { version: number; event: VendorEvent }[]; channels: string[] } = {
  version: 0,
  changes: [],
  channels: [],
};

beforeEach(() => {
  google.version = 0;
  google.changes = [];
  google.channels = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation((request) => Reflect.apply(fakeGoogle, undefined, [request]));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('New Event: Search Filter on a formatted description', () => {
  it('fires for a new event whose description shows the search phrase, with part of it in bold', async () => {
    const store = memoryStore();
    await trigger.onEnable(hookContext({ store }));

    createEvent({ id: 'plain', summary: 'Planning', description: 'Agenda: quarterly review of the roadmap' });
    createEvent({ id: 'formatted', summary: 'Planning', description: 'Agenda: <b>quarterly</b> review of the roadmap' });

    const fired = await trigger.run(hookContext({ store, headers: pushHeaders() }));
    const ids = fired.map((item) => (typeof item === 'object' && item !== null && 'id' in item ? String(item.id) : '')).sort();

    expect(ids, 'the event whose description reads "Agenda: quarterly review of the roadmap" with "quarterly" in bold starts no run').toEqual(['formatted', 'plain']);
  });
});

function createEvent({ id, summary, description }: { id: string; summary: string; description: string }): void {
  google.version += 1;
  const now = new Date().toISOString();
  google.changes.push({
    version: google.version,
    event: {
      kind: 'calendar#event',
      id,
      status: 'confirmed',
      summary,
      description,
      created: now,
      updated: now,
      eventType: 'default',
      start: { dateTime: '2026-12-10T10:00:00Z' },
      end: { dateTime: '2026-12-10T11:00:00Z' },
    },
  });
}

function changedSince(version: number): VendorEvent[] {
  const byId = new Map<string, VendorEvent>();
  google.changes.filter((change) => change.version > version).forEach((change) => byId.set(change.event.id, change.event));
  return Array.from(byId.values());
}

async function fakeGoogle(request: HttpRequest): Promise<{ status: number; headers: Record<string, string>; body: unknown }> {
  const body = isRecord(request.body) ? request.body : {};
  if (request.url.endsWith('/events/watch')) {
    const id = String(body['id']);
    google.channels.push(id);
    return { status: 200, headers: {}, body: { kind: 'api#channel', id, resourceId: 'res-primary', expiration: String(body['expiration']) } };
  }
  if (request.url.endsWith('/channels/stop')) {
    return { status: 200, headers: {}, body: '' };
  }
  const params: Record<string, string> = { ...(request.queryParams ?? {}) };
  const syncToken = params['syncToken'];
  const since = syncToken === undefined ? 0 : Number(syncToken.replace('tok-', ''));
  const page: Record<string, unknown> = { kind: 'calendar#events', nextSyncToken: `tok-${google.version}` };
  if (params['fields'] === undefined) {
    page['items'] = changedSince(since);
  }
  return { status: 200, headers: {}, body: page };
}

function pushHeaders(): Record<string, string> {
  return { 'x-goog-resource-state': 'exists', 'x-goog-channel-id': google.channels[google.channels.length - 1], 'x-goog-resource-id': 'res-primary' };
}

function memoryStore(): Store {
  const data = new Map<string, string>();
  return {
    async put<T>(key: string, value: T): Promise<T> {
      data.set(key, JSON.stringify(value));
      return value;
    },
    async get<T>(key: string): Promise<T | null> {
      const raw = data.get(key);
      return raw === undefined ? null : JSON.parse(raw);
    },
    async delete(key: string): Promise<void> {
      data.delete(key);
    },
  };
}

function hookContext({ store, headers }: { store: Store; headers?: Record<string, string> }): Parameters<typeof trigger.run>[0] {
  return Reflect.apply(fakeContext, undefined, [{ store, headers }]);
}

function fakeContext({ store, headers }: { store: Store; headers?: Record<string, string> }) {
  return {
    store,
    auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} },
    propsValue: { calendar_id: 'primary', event_types: undefined, search_filter: 'quarterly review', exclude_all_day: false },
    webhookUrl: 'https://cloud.example.com/api/v1/webhooks/flow-1',
    payload: { headers: headers ?? {}, body: {}, queryParams: {} },
    files: {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
