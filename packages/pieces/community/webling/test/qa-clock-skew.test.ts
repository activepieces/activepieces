import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { dataContext, dataTrigger, eventContext, eventTrigger, idsOf, jsonResponse, memoryStore } from './support';

const REAL_T0 = Date.UTC(2026, 9, 20, 9, 0, 0);
const SKEW_MS = 30_000;
const MIN = 60_000;

type Change = { id: number; serverMs: number; revision: number };

function fakeWebling() {
  let realNow = REAL_T0;
  let revision = 100;
  const changes: Change[] = [];
  const serverNow = () => realNow - SKEW_MS;
  vi.spyOn(Date, 'now').mockImplementation(() => realNow);
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req: { url: string }) => {
    const body = (list: Change[]) => ({
      objects: list.length ? { calendarevent: list.map((c) => c.id) } : {},
      deleted: [], context: [], definitions: [], settings: false, quota: false, subscription: false,
      revision, version: 720,
    });
    const byTime = /\/changes\/([0-9]+)$/.exec(req.url);
    if (byTime) {
      const sinceMs = Number(byTime[1]) * 1000;
      return jsonResponse({ body: body(changes.filter((c) => c.serverMs >= sinceMs)) });
    }
    const byRev = /\/replicate\/([0-9]+)$/.exec(req.url);
    if (byRev) {
      return jsonResponse({ body: body(changes.filter((c) => c.revision > Number(byRev[1]))) });
    }
    if (/\/replicate$/.test(req.url)) {
      return jsonResponse({ body: { revision, version: 720 } });
    }
    const byId = /\/calendarevent\/([0-9,]+)\?/.exec(req.url);
    if (byId) {
      const ids = byId[1].split(',');
      return jsonResponse({ body: ids.map((id) => ({ id: Number(id), type: 'calendarevent', parents: [235], meta: { lastmodified: '2026-10-20 09:00:00' }, properties: {} })) });
    }
    throw new Error(`unexpected request ${req.url}`);
  });
  return {
    advance: (ms: number) => { realNow += ms; },
    edit: (id: number) => { revision += 1; changes.push({ id, serverMs: serverNow(), revision }); },
  };
}

afterEach(() => vi.restoreAllMocks());

describe('QA clock skew: worker clock ahead of Webling', () => {
  it('New or Updated Event does not lose an edit made after enable', async () => {
    const api = fakeWebling();
    const c = eventContext({ store: memoryStore() });
    await eventTrigger.onEnable(c);
    api.advance(10_000);
    api.edit(4434);
    api.advance(5 * MIN);
    const first = idsOf({ items: await eventTrigger.run(c) });
    api.advance(5 * MIN);
    const second = idsOf({ items: await eventTrigger.run(c) });
    expect([...first, ...second]).toEqual(['4434']);
  });

  it('On Changed Data does not lose a change made after enable', async () => {
    const api = fakeWebling();
    const c = dataContext({ store: memoryStore() });
    await dataTrigger.onEnable(c);
    api.advance(10_000);
    api.edit(4434);
    api.advance(5 * MIN);
    const first = await dataTrigger.run(c);
    api.advance(5 * MIN);
    const second = await dataTrigger.run(c);
    expect(first.length + second.length).toBe(1);
  });
});
