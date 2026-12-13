import {
  AppConnectionType,
  createMockPollingTriggerContext,
  InputPropertyMap,
  StaticPropsValue,
  TriggerHookContext,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newEventName } from '../src/lib/triggers/new-event-name';
import { newSite } from '../src/lib/triggers/new-site';
import { fathomAuth } from '../src/lib/auth';

const fetchMock = vi.fn();

function reply({ body }: { body: unknown }) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status: 200 }));
}

function makeContext<Props extends InputPropertyMap>({ propsValue, data, isRepublish }: MakeContextParams<Props>): TriggerHookContext<typeof fathomAuth, Props, TriggerStrategy.POLLING> {
  return {
    ...createMockPollingTriggerContext<Props>({ propsValue }),
    auth: { type: AppConnectionType.SECRET_TEXT, secret_text: 'tok' },
    isRepublish,
    store: {
      put: async <T>(key: string, value: T) => {
        data.set(key, value);
        return value;
      },
      get: async <T>(key: string) => {
        const value: T | null = data.has(key) ? JSON.parse(JSON.stringify(data.get(key))) : null;
        return value;
      },
      delete: async (key: string) => {
        data.delete(key);
      },
    },
  };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('new_site trigger', () => {
  it('emits only sites not seen before, across pages', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: {}, data });
    reply({ body: { has_more: false, data: [{ id: 'A' }, { id: 'B' }] } });
    await newSite.onEnable(context);
    reply({ body: { has_more: true, data: [{ id: 'C' }] } });
    reply({ body: { has_more: false, data: [{ id: 'D' }] } });
    await expect(newSite.run(context)).resolves.toEqual([{ id: 'C' }, { id: 'D' }]);
    expect(String(fetchMock.mock.calls[1][0])).toContain('starting_after=B');
    expect(String(fetchMock.mock.calls[2][0])).toContain('starting_after=C');
    reply({ body: { has_more: false, data: [] } });
    await expect(newSite.run(context)).resolves.toEqual([]);
    expect(String(fetchMock.mock.calls[3][0])).toContain('starting_after=D');
  });

  it('still detects a new site after the newest one was deleted', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: {}, data });
    reply({ body: { has_more: false, data: [{ id: 'A' }, { id: 'B' }] } });
    await newSite.onEnable(context);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }));
    reply({ body: { has_more: false, data: [{ id: 'D' }] } });
    await expect(newSite.run(context)).resolves.toEqual([{ id: 'D' }]);
    expect(String(fetchMock.mock.calls[1][0])).toContain('starting_after=B');
    expect(String(fetchMock.mock.calls[2][0])).toContain('starting_after=A');
  });
  it('still fires sites created after the last poll when every remembered site was deleted', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: {}, data });
    reply({ body: { has_more: false, data: [{ id: 'A', created_at: '2026-01-01 10:00:00' }] } });
    await newSite.onEnable(context);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }));
    reply({ body: { has_more: false, data: [{ id: 'C', created_at: '2026-01-02 09:00:00' }] } });
    await expect(newSite.run(context)).resolves.toEqual([{ id: 'C', created_at: '2026-01-02 09:00:00' }]);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ has_more: false, data: [] }), { status: 200 }));
    await expect(newSite.run(context)).resolves.toEqual([]);
  });
  it('does not re-fire sites already emitted when the cursor falls back to creation time', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: {}, data });
    reply({ body: { has_more: false, data: [{ id: 'A', created_at: '2026-01-01 10:00:00' }] } });
    await newSite.onEnable(context);
    reply({ body: { has_more: false, data: [{ id: 'B', created_at: '2026-01-02 10:00:00' }] } });
    await expect(newSite.run(context)).resolves.toEqual([{ id: 'B', created_at: '2026-01-02 10:00:00' }]);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }));
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }));
    reply({ body: { has_more: false, data: [{ id: 'C', created_at: '2026-01-03 10:00:00' }] } });
    await expect(newSite.run(context)).resolves.toEqual([{ id: 'C', created_at: '2026-01-03 10:00:00' }]);
  });
  it('keeps its checkpoint across a republish (onDisable then onEnable)', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: {}, data });
    reply({ body: { has_more: false, data: [{ id: 'A' }] } });
    await newSite.onEnable(context);
    const republish = makeContext({ propsValue: {}, data, isRepublish: true });
    await newSite.onDisable(republish);
    await newSite.onEnable(republish);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    reply({ body: { has_more: false, data: [{ id: 'B' }] } });
    await expect(newSite.run(context)).resolves.toEqual([{ id: 'B' }]);
  });

  it('starts a fresh baseline when a turned-off flow is published again with the same input', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: {}, data });
    reply({ body: { has_more: false, data: [{ id: 'A' }] } });
    await newSite.onEnable(context);
    await newSite.onDisable(context);
    reply({ body: { has_more: false, data: [{ id: 'A' }, { id: 'B' }] } });
    await newSite.onEnable(makeContext({ propsValue: {}, data, isRepublish: true }));
    reply({ body: { has_more: false, data: [] } });
    await expect(newSite.run(context)).resolves.toEqual([]);
  });

  it('starts a fresh baseline when the flow is turned off and on again', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: {}, data });
    reply({ body: { has_more: false, data: [{ id: 'A' }] } });
    await newSite.onEnable(context);
    await newSite.onDisable(context);
    reply({ body: { has_more: false, data: [{ id: 'A' }, { id: 'B' }] } });
    await newSite.onEnable(context);
    reply({ body: { has_more: false, data: [] } });
    await expect(newSite.run(context)).resolves.toEqual([]);
  });
});

describe('new_event_name trigger', () => {
  it('dedupes by name even when new names sort before old ones', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: { site_id: 'S' }, data });
    reply({ body: { has_more: false, data: [{ name: 'Purchase' }] } });
    await newEventName.onEnable(context);
    reply({ body: { has_more: false, data: [{ name: 'Add to cart' }, { name: 'Purchase' }] } });
    await expect(newEventName.run(context)).resolves.toEqual([{ name: 'Add to cart' }]);
    expect(new URL(String(fetchMock.mock.calls[1][0])).pathname).toBe('/v1/sites/S/events');
    reply({ body: { has_more: false, data: [{ name: 'Add to cart' }, { name: 'Purchase' }] } });
    await expect(newEventName.run(context)).resolves.toEqual([]);
  });

  it('does not move the checkpoint when a page fails', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: { site_id: 'S' }, data });
    reply({ body: { has_more: false, data: [{ name: 'A' }] } });
    await newEventName.onEnable(context);
    reply({ body: { has_more: true, data: [{ name: 'A' }, { name: 'B' }] } });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'busy' }), { status: 503 }));
    await expect(newEventName.run(context)).rejects.toThrow(/503/);
    expect(data.get('fathom_new_event_name_seen_S_0')).toHaveLength(1);
  });
  it('stores short fingerprints, not the names, so long names fit the store', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: { site_id: 'S' }, data });
    reply({ body: { has_more: false, data: [{ name: 'x'.repeat(255) }] } });
    await newEventName.onEnable(context);
    expect(data.get('fathom_new_event_name_seen_S_0')).toEqual([expect.stringMatching(/^[0-9a-f]{16}$/)]);
    reply({ body: { has_more: false, data: [{ name: 'x'.repeat(255) }, { name: 'y' }] } });
    await expect(newEventName.run(context)).resolves.toEqual([{ name: 'y' }]);
  });

  it('starts a fresh baseline when the flow is turned off and on again', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: { site_id: 'S' }, data });
    reply({ body: { has_more: false, data: [{ name: 'A' }] } });
    await newEventName.onEnable(context);
    reply({ body: { has_more: false, data: [{ name: 'A' }, { name: 'B' }] } });
    await newEventName.onEnable(context);
    reply({ body: { has_more: false, data: [{ name: 'A' }, { name: 'B' }] } });
    await expect(newEventName.run(context)).resolves.toEqual([]);
  });

  it('keeps its checkpoint across a republish', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: { site_id: 'S' }, data });
    reply({ body: { has_more: false, data: [{ name: 'A' }] } });
    await newEventName.onEnable(context);
    await newEventName.onEnable(makeContext({ propsValue: { site_id: 'S' }, data, isRepublish: true }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    reply({ body: { has_more: false, data: [{ name: 'A' }, { name: 'B' }] } });
    await expect(newEventName.run(context)).resolves.toEqual([{ name: 'B' }]);
  });

  it('tracks more than 20,000 event names across store chunks that each fit the store limit', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: { site_id: 'S' }, data });
    const names = Array.from({ length: 25000 }, (_, index) => ({ name: `e${index}` }));
    reply({ body: { has_more: false, data: names } });
    await newEventName.onEnable(context);
    expect(data.get('fathom_new_event_name_seen_S_n')).toBe(2);
    expect(JSON.stringify(data.get('fathom_new_event_name_seen_S_0')).length).toBeLessThan(512 * 1024);
    reply({ body: { has_more: false, data: [...names, { name: 'fresh' }] } });
    await expect(newEventName.run(context)).resolves.toEqual([{ name: 'fresh' }]);
  });

  it('does not fire again for a name that leaves the list and comes back', async () => {
    const data = new Map();
    const context = makeContext({ propsValue: { site_id: 'S' }, data });
    reply({ body: { has_more: false, data: [{ name: 'A' }, { name: 'B' }] } });
    await newEventName.onEnable(context);
    reply({ body: { has_more: false, data: [{ name: 'A' }] } });
    await expect(newEventName.run(context)).resolves.toEqual([]);
    reply({ body: { has_more: false, data: [{ name: 'A' }, { name: 'B' }] } });
    await expect(newEventName.run(context)).resolves.toEqual([]);
  });

  it('keeps a separate checkpoint per site', async () => {
    const data = new Map();
    reply({ body: { has_more: false, data: [{ name: 'A' }] } });
    await newEventName.onEnable(makeContext({ propsValue: { site_id: 'S' }, data }));
    const other = makeContext({ propsValue: { site_id: 'T' }, data });
    reply({ body: { has_more: false, data: [{ name: 'X' }, { name: 'Y' }] } });
    await newEventName.onEnable(other);
    reply({ body: { has_more: false, data: [{ name: 'X' }, { name: 'Y' }, { name: 'Z' }] } });
    await expect(newEventName.run(other)).resolves.toEqual([{ name: 'Z' }]);
    expect(data.get('fathom_new_event_name_seen_S_0')).toHaveLength(1);
  });
});

type MakeContextParams<Props extends InputPropertyMap> = {
  propsValue: StaticPropsValue<Props>;
  data: Map<string, unknown>;
  isRepublish?: boolean;
};
