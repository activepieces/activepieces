import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEventById } from '../src/lib/actions/get-event-by-id';
import { aiGetEvent } from '../src/lib/actions/ai-get-event';

afterEach(() => vi.restoreAllMocks());

describe('PIE-1332 Get Event by ID on a deleted event', () => {
  it('fails with a deleted message', async () => {
    mockEvent({ id: 'evt12345', status: 'cancelled' });
    await expect(getEventById.run(context({ calendar_id: 'primary', event_id: 'evt12345' }))).rejects.toThrow('was deleted');
  });

  it('the agent Get Event tool fails too', async () => {
    mockEvent({ id: 'evt12345', status: 'cancelled' });
    await expect(aiGetEvent.run(context({ calendar_id: 'primary', event_id: 'evt12345' }))).rejects.toThrow('was deleted');
  });

  it('returns a confirmed event', async () => {
    mockEvent({ id: 'evt12345', status: 'confirmed', summary: 'Standup' });
    const out = await getEventById.run(context({ calendar_id: 'primary', event_id: 'evt12345' }));
    expect(out.summary).toBe('Standup');
  });
});

function mockEvent(body: Record<string, unknown>): void {
  vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body });
}

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
