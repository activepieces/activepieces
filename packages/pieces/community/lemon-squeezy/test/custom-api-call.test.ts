import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lemonSqueezyCustomApiCall } from '../src/lib/actions/custom-api-call';
import { AUTH, installFetch, jsonResponse, runAction } from './helpers';

const BASE = 'https://api.lemonsqueezy.com/v1';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Custom API Call', () => {
  it.each(['/stores', 'stores', `${BASE}/stores`])('sends the API key for %s', async (url) => {
    const { calls } = installFetch({ 'GET /stores': () => jsonResponse({ value: { data: [] } }) });
    expect(await call({ url })).toMatchObject({ status: 200, headers: { 'content-type': 'application/vnd.api+json' }, body: { data: [] } });
    expect(calls[0].url.toString()).toBe(`${BASE}/stores`);
    expect(calls[0].headers).toMatchObject({ authorization: `Bearer ${AUTH.secret_text}`, accept: 'application/vnd.api+json' });
  });

  it.each([
    'https://files.example.com/stores',
    'http://files.example.com/stores',
    'https://api.lemonsqueezy.com.evil.example.com/stores',
    'https://app.lemonsqueezy.com/stores',
  ])('calls %s without the API key', async (url) => {
    const { calls } = installFetch({ 'GET /stores': () => jsonResponse({ value: {} }) });
    await call({ url });
    expect(calls[0].url.toString()).toBe(url);
    expect(calls[0].headers['accept']).toBe('application/vnd.api+json');
    expect(JSON.stringify(calls[0].headers)).not.toContain(AUTH.secret_text);
  });

  it.each([
    'http://api.lemonsqueezy.com/v1/stores',
    'https://api.lemonsqueezy.com:8443/v1/stores',
    'https://a:b@api.lemonsqueezy.com/v1/stores',
    '//evil.example.com/x',
    'ftp://files.example.com/x',
  ])('refuses %s', async (url) => {
    const { fetchMock } = installFetch({});
    await expect(call({ url })).rejects.toThrow('Use a path such as /stores');
    expect(await call({ url, props: { failsafe: true, method: 'POST', body_type: 'json', body: { data: { a: 1 } } } })).toEqual({
      response: { status: 0, body: expect.stringContaining('Use a path such as /stores') },
      request: { body: { a: 1 } },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts an encoded slash in the query', async () => {
    const { calls } = installFetch({ 'GET /stores': () => jsonResponse({ value: {} }) });
    await call({ url: '/stores?address=12%2F3' });
    expect(calls[0].url.searchParams.get('address')).toBe('12/3');
  });

  it('joins lists in query parameters with commas', async () => {
    const { calls } = installFetch({ 'GET /orders': () => jsonResponse({ value: {} }) });
    await call({ url: '/orders', props: { queryParams: { include: ['store', 'customer'], ids: [1, 2] } } });
    expect(calls[0].url.searchParams.get('include')).toBe('store,customer');
    expect(calls[0].url.searchParams.get('ids')).toBe('1,2');
  });

  it('passes on a body saved without a body type', async () => {
    const { calls } = installFetch({ 'POST /checkouts': () => jsonResponse({ value: {} }) });
    await call({ url: '/checkouts', props: { method: 'POST', body: { data: { type: 'checkouts' } } } });
    await call({ url: '/checkouts', props: { method: 'POST', body: '{"data":{"type":"checkouts"}}' } });
    expect(calls.map((sent) => sent.body)).toEqual([{ data: { type: 'checkouts' } }, { data: { type: 'checkouts' } }]);
  });

  it.each([
    { followRedirects: true, redirect: 'follow' },
    { followRedirects: false, redirect: 'manual' },
  ])('honours Follow Redirects = $followRedirects', async ({ followRedirects, redirect }) => {
    const { fetchMock } = installFetch({ 'GET /stores': () => jsonResponse({ value: {} }) });
    await call({ url: '/stores', props: { followRedirects } });
    expect(fetchMock.mock.calls[0][1]?.redirect).toBe(redirect);
  });

  it('declares no output schema, so headers and the error output stay visible', () => {
    expect(lemonSqueezyCustomApiCall.outputSchema).toBeUndefined();
  });
});

function call({ url, props = {} }: { url: string; props?: Record<string, unknown> }) {
  return runAction({ action: lemonSqueezyCustomApiCall, props: { method: 'GET', url: { url }, ...props } });
}
