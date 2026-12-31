import { httpClient, HttpRequest } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newBitlinkCreatedTrigger } from '../src/lib/triggers/new-bitlink-created';

const NOW = Date.parse('2026-11-19T10:00:00Z') / 1000;
const STATE_KEY = 'bitly-new-bitlink-state';
const POLL_STATE_KEY = 'bitly-new-bitlink-poll-state';
const IDS_KEY = 'bitly-last-bitlink-ids';

function makeStore({ initial = {} }: { initial?: Record<string, unknown> } = {}) {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    get: async (key: string) => data.get(key) ?? null,
    put: async (key: string, value: unknown) => data.set(key, value),
    delete: async (key: string) => data.delete(key),
  };
}

function link({ id, at, archived = false }: { id: string; at: number; archived?: boolean }): FakeLink {
  return { id, archived, title: id, tags: [], created_at: new Date(at * 1000).toISOString().replace('.000Z', '+0000') };
}

function series({ prefix, count, newest, step }: { prefix: string; count: number; newest: number; step: number }): FakeLink[] {
  return Array.from({ length: count }, (_, i) => link({ id: `bit.ly/${prefix}${i}`, at: newest - i * step }));
}

function fakeBitly({ links }: { links: FakeLink[] }) {
  return vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request: HttpRequest) => {
    const query = new URL(request.url).searchParams;
    const createdAfter = Number(query.get('created_after') ?? 0);
    const start = Number(query.get('search_after') ?? 0);
    const size = Number(query.get('size') ?? 50);
    const matching = links
      .filter((item) => Date.parse(item.created_at) / 1000 >= createdAfter)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const end = start + size;
    const body = { links: matching.slice(start, end), pagination: { search_after: end < matching.length ? String(end) : '' } };
    return { status: 200, headers: {}, body };
  });
}

async function call({ method, store, isRepublish = false }: { method: 'run' | 'onEnable' | 'onDisable'; store: unknown; isRepublish?: boolean }): Promise<string[]> {
  const context = { auth: { props: { accessToken: 'tok' } }, store, isRepublish, propsValue: { group_guid: 'Bg1' } };
  const out: unknown = await Reflect.apply(newBitlinkCreatedTrigger[method], newBitlinkCreatedTrigger, [context]);
  return Array.isArray(out) ? out.map((item) => item.id) : [];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('turning on New Bitlink Created', () => {
  it('sends none of 250 links created just before, then only the new one', async () => {
    const links = series({ prefix: 'old', count: 250, newest: NOW, step: 0.4 }).map((item, i) => link({ id: item.id, at: NOW - Math.floor(i * 0.4) }));
    fakeBitly({ links });
    const store = makeStore();
    await call({ method: 'onEnable', store });
    expect(await call({ method: 'run', store })).toEqual([]);
    links.push(link({ id: 'bit.ly/new', at: NOW + 5 }));
    expect(await call({ method: 'run', store })).toEqual(['bit.ly/new']);
    expect(await call({ method: 'run', store })).toEqual([]);
  });

  it('starts once for each of two links created in the same second as the newest old one', async () => {
    const links = [link({ id: 'bit.ly/old', at: NOW })];
    fakeBitly({ links });
    const store = makeStore();
    await call({ method: 'onEnable', store });
    links.push(link({ id: 'bit.ly/tie1', at: NOW }), link({ id: 'bit.ly/tie2', at: NOW }));
    expect((await call({ method: 'run', store })).sort()).toEqual(['bit.ly/tie1', 'bit.ly/tie2']);
    expect(await call({ method: 'run', store })).toEqual([]);
  });
});

describe('publishing an upgraded flow', () => {
  it('keeps the links waiting since the last poll of 0.3.2', async () => {
    const old = series({ prefix: 'old', count: 80, newest: NOW, step: 60 });
    const waiting = [link({ id: 'bit.ly/tie', at: NOW }), ...series({ prefix: 'wait', count: 150, newest: NOW + 1500, step: 10 })];
    const store = makeStore({ initial: { [POLL_STATE_KEY]: { ids: old.slice(0, 50).map((item) => item.id), createdAt: NOW * 1000 } } });
    fakeBitly({ links: [...old, ...waiting] });
    await call({ method: 'onEnable', store, isRepublish: true });
    expect((await call({ method: 'run', store })).sort()).toEqual(waiting.map((item) => item.id).sort());
    expect(await call({ method: 'run', store })).toEqual([]);
    expect([...store.data.keys()]).toEqual([STATE_KEY]);
  });

  it('keeps the links waiting since the last poll of 0.3.1 and older, past one page', async () => {
    const old = series({ prefix: 'old', count: 300, newest: NOW, step: 1 });
    const waiting = series({ prefix: 'wait', count: 150, newest: NOW + 1500, step: 10 });
    const store = makeStore({ initial: { [IDS_KEY]: old.slice(0, 50).map((item) => item.id) } });
    fakeBitly({ links: [...old, ...waiting] });
    await call({ method: 'onEnable', store, isRepublish: true });
    expect((await call({ method: 'run', store })).sort()).toEqual(waiting.map((item) => item.id).sort());
    expect(await call({ method: 'run', store })).toEqual([]);
  });

  it('sends no old links when nothing new was created, even with many links in the last two minutes', async () => {
    const old = Array.from({ length: 250 }, (_, i) => link({ id: `bit.ly/old${i}`, at: NOW - Math.floor(i / 5) }));
    const store = makeStore({ initial: { [IDS_KEY]: old.slice(0, 50).map((item) => item.id) } });
    fakeBitly({ links: old });
    await call({ method: 'onEnable', store, isRepublish: true });
    const first = await call({ method: 'run', store });
    expect(first).toEqual([]);
    old.push(link({ id: 'bit.ly/new', at: NOW + 1 }));
    expect(await call({ method: 'run', store })).toEqual(['bit.ly/new']);
  });

  it('sends the first link of a group that was empty at the last poll', async () => {
    const store = makeStore({ initial: { [POLL_STATE_KEY]: { ids: [], createdAt: 0 } } });
    fakeBitly({ links: [link({ id: 'bit.ly/first', at: NOW })] });
    await call({ method: 'onEnable', store, isRepublish: true });
    expect(await call({ method: 'run', store })).toEqual(['bit.ly/first']);
  });

  it('sends no old links when the newest known link was deleted and nothing new was created', async () => {
    const links = series({ prefix: 'old', count: 3, newest: NOW - 3600, step: 60 });
    const store = makeStore({ initial: { [POLL_STATE_KEY]: { ids: ['bit.ly/deleted', ...links.map((item) => item.id)], createdAt: NOW * 1000 } } });
    fakeBitly({ links });
    await call({ method: 'onEnable', store, isRepublish: true });
    expect(await call({ method: 'run', store })).toEqual([]);
    expect(await call({ method: 'run', store })).toEqual([]);
    links.push(link({ id: 'bit.ly/new', at: NOW + 60 }));
    expect(await call({ method: 'run', store })).toEqual(['bit.ly/new']);
  });
});

it('republishing keeps the links waiting since the last poll', async () => {
  const links = [link({ id: 'bit.ly/old', at: NOW })];
  fakeBitly({ links });
  const store = makeStore();
  await call({ method: 'onEnable', store });
  links.push(link({ id: 'bit.ly/waiting', at: NOW + 30 }));
  await call({ method: 'onDisable', store, isRepublish: true });
  await call({ method: 'onEnable', store, isRepublish: true });
  expect(await call({ method: 'run', store })).toEqual(['bit.ly/waiting']);
});

it('turning a flow off and on again starts from now, not from the old saved state', async () => {
  const links = [link({ id: 'bit.ly/while-off', at: NOW })];
  const store = makeStore({ initial: { [POLL_STATE_KEY]: { ids: [], createdAt: 0 } } });
  fakeBitly({ links });
  await call({ method: 'onEnable', store });
  expect(await call({ method: 'run', store })).toEqual([]);
});

type FakeLink = { id: string; archived: boolean; title: string; tags: string[]; created_at: string };
