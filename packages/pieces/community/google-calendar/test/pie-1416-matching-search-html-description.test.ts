import { HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, Store } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newEventMatchingSearch as trigger } from '../src/lib/triggers/new-event-matching-search';
import { eventText } from '../src/lib/common/event-text';

const events: VendorEvent[] = [];
let clock = Date.parse('2026-12-01T10:00:00.000Z');

beforeEach(() => {
  events.length = 0;
  clock = Date.parse('2026-12-01T10:00:00.000Z');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(clock);
  vi.spyOn(httpClient, 'sendRequest').mockImplementation((request) => Reflect.apply(fakeVendor, undefined, [request]));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('PIE-1416 New Event Matching Search on a formatted description', () => {
  it('matches the search phrase in the description when part of it is bold', async () => {
    const store = memoryStore();
    await trigger.onEnable(hookContext({ store }));

    tick();
    createEvent({ id: 'plain', description: 'Agenda: quarterly review of the roadmap' });
    createEvent({ id: 'formatted', description: 'Agenda: <b>quarterly</b> review of the roadmap' });
    createEvent({ id: 'other', description: 'Agenda: <i>budget</i>' });
    tick();

    const fired = await trigger.run(hookContext({ store }));
    expect(fired.map(idOf).sort()).toEqual(['formatted', 'plain']);
  });
});

describe('eventText.plain', () => {
  it('strips tags, decodes entities and collapses whitespace', () => {
    expect(eventText.plain('A<br>B&nbsp;&amp;&lt;C&gt; &quot;d&#39;e&#x41;</p><p>z')).toBe('A B &<C> "d\'eA z');
  });

  it('keeps a raw-text match for terms that look like markup', () => {
    expect(eventText.includesText({ text: 'see <b>this</b>', searchTerm: '<b>' })).toBe(true);
    expect(eventText.includesText({ text: undefined, searchTerm: 'x' })).toBe(false);
  });

  it('does not match tag or attribute names that are not visible text', () => {
    const html = '<p><span style="color:red">Budget review</span> &amp; notes</p>';
    expect(eventText.includesText({ text: html, searchTerm: 'style' })).toBe(false);
    expect(eventText.includesText({ text: html, searchTerm: 'color' })).toBe(false);
    expect(eventText.includesText({ text: html, searchTerm: 'amp' })).toBe(false);
    expect(eventText.includesText({ text: html, searchTerm: 'budget review' })).toBe(true);
  });
});

function tick(): void {
  clock += 60_000;
  vi.setSystemTime(clock);
}

function createEvent({ id, description }: { id: string; description: string }): void {
  clock += 1;
  vi.setSystemTime(clock);
  const now = new Date(clock).toISOString();
  events.push({
    kind: 'calendar#event',
    id,
    status: 'confirmed',
    summary: 'Planning',
    description,
    created: now,
    updated: now,
    start: { dateTime: new Date(clock + 86_400_000).toISOString() },
    end: { dateTime: new Date(clock + 86_400_000 + 1_800_000).toISOString() },
    organizer: { email: 'me@example.com', self: true },
  });
}

async function fakeVendor(request: HttpRequest): Promise<{ status: number; headers: Record<string, string>; body: unknown }> {
  const params: Record<string, string> = { ...(request.queryParams ?? {}) };
  const updatedMin = params['updatedMin'] ? Date.parse(params['updatedMin']) : 0;
  const items = events.filter((event) => Date.parse(event.updated) >= updatedMin);
  return { status: 200, headers: {}, body: { kind: 'calendar#events', items } };
}

function idOf(item: unknown): string {
  return typeof item === 'object' && item !== null && 'id' in item ? String(item.id) : '';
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

function hookContext({ store }: { store: Store }): Parameters<typeof trigger.run>[0] {
  return Reflect.apply(fakeContext, undefined, [{ store }]);
}

function fakeContext({ store }: { store: Store }) {
  return {
    store,
    auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} },
    propsValue: { calendar_id: 'primary', search_term: 'quarterly review', event_types: undefined, search_fields: ['description'] },
    files: {},
  };
}

type VendorEvent = {
  kind: string;
  id: string;
  status: string;
  summary: string;
  description: string;
  created: string;
  updated: string;
  start: { dateTime: string };
  end: { dateTime: string };
  organizer: { email: string; self?: boolean };
};
