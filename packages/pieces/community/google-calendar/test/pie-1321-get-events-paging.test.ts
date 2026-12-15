import { HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runGetEvents } from '../src/lib/actions/get-events';
import { aiListEvents } from '../src/lib/actions/ai-list-events';

afterEach(() => vi.restoreAllMocks());

describe('PIE-1321 Get Events follows pagination', () => {
  it('collects every page and keeps eventTypes on later pages', async () => {
    const calls = mockGoogle((request) =>
      request.queryParams?.['pageToken'] === 'p2'
        ? { items: [{ id: 'b' }] }
        : { summary: 'Work', timeZone: 'UTC', items: [{ id: 'a' }], nextPageToken: 'p2' },
    );
    const out = await runGetEvents(context({ calendar_id: 'primary', event_types: ['default', 'focusTime'], singleEvents: false }));
    expect(calls).toHaveLength(2);
    expect(calls[1].url).toContain('eventTypes=default&eventTypes=focusTime');
    expect(calls[1].queryParams?.['maxResults']).toBe('2500');
    expect(out.body.items).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(out.body.summary).toBe('Work');
    expect(out.body.nextPageToken).toBeNull();
    expect(out.truncated).toBe(false);
    expect(out.status).toBe(200);
  });

  it('stops at 5,000 events (2 pages of 2,500) and flags the result as truncated', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let page = 0;
    const calls = mockGoogle(() => {
      page += 1;
      return { items: Array.from({ length: 2500 }, (_, i) => ({ id: `e${page}-${i}` })), nextPageToken: `p${page + 1}` };
    });
    const out = await runGetEvents(context({ calendar_id: 'primary', event_types: [], singleEvents: false }));
    expect(calls).toHaveLength(2);
    expect(out.body.items).toHaveLength(5000);
    expect(out.truncated).toBe(true);
    expect(out.body.nextPageToken).toBe('p3');
  });

  it('stops early once the collected events pass about 10 MB', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let page = 0;
    const big = 'x'.repeat(6 * 1024 * 1024);
    const calls = mockGoogle(() => {
      page += 1;
      return { items: [{ id: `e${page}`, description: big }], nextPageToken: `p${page + 1}` };
    });
    const out = await runGetEvents(context({ calendar_id: 'primary', event_types: [], singleEvents: false }));
    expect(calls).toHaveLength(2);
    expect(out.truncated).toBe(true);
    expect(out.body.nextPageToken).toBe('p3');
  });

  it('checks the 60 s deadline before each request', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const calls = mockGoogle(() => {
      now += 58_000;
      return { items: [{ id: 'a' }], nextPageToken: 'p2' };
    });
    const out = await runGetEvents(context({ calendar_id: 'primary', event_types: [], singleEvents: false }));
    expect(calls).toHaveLength(1);
    expect(out.truncated).toBe(true);
    expect(out.body.nextPageToken).toBe('p2');
  });

  it('the agent List Events tool pages too', async () => {
    const calls = mockGoogle((request) => (request.queryParams?.['pageToken'] ? { items: [{ id: 'b' }] } : { items: [{ id: 'a' }], nextPageToken: 'x' }));
    await aiListEvents.run(context({ calendar_id: 'primary', event_types: [], singleEvents: false }));
    expect(calls).toHaveLength(2);
    expect(calls[0].queryParams?.['maxResults']).toBe('250');
  });

  it('the agent List Events tool stops at 250 events', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const calls = mockGoogle(() => ({ items: Array.from({ length: 250 }, (_, i) => ({ id: `e${i}` })), nextPageToken: 'more' }));
    const out = await aiListEvents.run(context({ calendar_id: 'primary', event_types: [], singleEvents: false }));
    expect(calls).toHaveLength(1);
    expect(out.body.items).toHaveLength(250);
    expect(out.truncated).toBe(true);
    expect(out.body.nextPageToken).toBe('more');
  });

  it('declares truncated in the output schema', () => {
    const keys = (aiListEvents.outputSchema?.fields ?? []).map((field) => field.key);
    expect(keys).toContain('truncated');
    expect(keys).toContain('nextPageToken');
  });
});

describe('Get Events without event_types (live crash on 0.14.6)', () => {
  it('does not crash and sends no eventTypes filter', async () => {
    const calls = mockGoogle(() => ({ items: [{ id: 'a' }] }));
    const out = await runGetEvents(context({ calendar_id: 'primary', singleEvents: false }));
    expect(out.body.items).toEqual([{ id: 'a' }]);
    expect(calls[0].url).not.toContain('eventTypes');
  });
});

function mockGoogle(answer: (request: HttpRequest) => unknown): HttpRequest[] {
  const calls: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    calls.push(request);
    return { status: 200, headers: {}, body: answer(request) };
  });
  return calls;
}

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
