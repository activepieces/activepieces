import { describe, it, expect, vi, beforeEach } from 'vitest';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { everyinfraRequest, TRANSCRIPT_ACTIONS } from '../src/lib/common/client';

describe('everyinfraRequest', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('sends Bearer auth and Idempotency-Key on POST search', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValueOnce({
      status: 200,
      headers: {},
      body: { ok: true, results: [{ title: 'EveryInfra' }] },
    });

    const out = await everyinfraRequest({
      apiKey: 'ei_test_key',
      method: HttpMethod.POST,
      path: '/api/v1/search',
      body: { tool: 'web', params: { q: 'everyinfra' } },
    });

    expect(out).toEqual({ ok: true, results: [{ title: 'EveryInfra' }] });
    expect(spy).toHaveBeenCalledTimes(1);
    const req = spy.mock.calls[0][0];
    expect(req.url).toBe('https://api.everyinfra.com/api/v1/search');
    expect(req.headers?.['Authorization']).toBe('Bearer ei_test_key');
    expect(String(req.headers?.['Idempotency-Key'])).toMatch(/^ap-[0-9a-f]{16}$/);
  });

  it('polls async job_id until completed', async () => {
    vi.useFakeTimers();
    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce({
        status: 202,
        headers: {},
        body: { status: 'running', job_id: 'job_42' },
      })
      .mockResolvedValueOnce({
        status: 200,
        headers: {},
        body: { status: 'completed', data: { items: [1, 2] } },
      });

    const promise = everyinfraRequest({
      apiKey: 'ei_test_key',
      method: HttpMethod.POST,
      path: '/api/v1/social',
      body: { platform: 'xiaohongshu', action: 'search', params: { keyword: 'tea' } },
    });

    await vi.advanceTimersByTimeAsync(3100);
    const out = await promise;
    vi.useRealTimers();

    expect(out).toEqual({ status: 'completed', data: { items: [1, 2] } });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[1][0].url).toBe('https://api.everyinfra.com/api/v1/jobs/job_42');
  });

  it('exposes all 9 platform-native transcript actions', () => {
    expect(Object.keys(TRANSCRIPT_ACTIONS).sort()).toEqual([
      'bilibili',
      'douyin',
      'facebook',
      'linkedin',
      'reddit',
      'tiktok',
      'twitter',
      'youku',
      'youtube',
    ]);
  });
});
