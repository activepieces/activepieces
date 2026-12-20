import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { dataContext, dataTrigger, jsonResponse, memoryStore } from './support';

const T0 = Date.UTC(2026, 9, 20, 9, 0, 0);
const MIN = 60_000;
const empty = { objects: {}, deleted: [], context: [], definitions: [], settings: false, quota: false, subscription: false, revision: '4758', version: '2560' };

afterEach(() => vi.restoreAllMocks());

describe('PIE-917 Webling On Changed Data', () => {
  it('does not start a run when nothing changed', async () => {
    let changes: Record<string, unknown> = empty;
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => jsonResponse({ body: request.url.endsWith('/replicate') ? { revision: 4758 } : changes }));
    const ctx = dataContext({ store: memoryStore() });
    const at = (ms: number) => vi.spyOn(Date, 'now').mockReturnValue(ms);
    at(T0); await dataTrigger.onEnable(ctx);
    at(T0 + 5 * MIN); const quiet = await dataTrigger.run(ctx);
    changes = { ...empty, objects: { member: [4270] }, revision: '4759' };
    at(T0 + 10 * MIN); const changed = await dataTrigger.run(ctx);
    changes = empty;
    at(T0 + 15 * MIN); const quietAgain = await dataTrigger.run(ctx);
    expect({ quiet: quiet.length, changed: changed.length, quietAgain: quietAgain.length }).toEqual({ quiet: 0, changed: 1, quietAgain: 0 });
  });
});
