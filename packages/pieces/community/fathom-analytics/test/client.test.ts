import { HttpMethod } from '@activepieces/pieces-common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fathomClient, fathomInput, FathomApiError } from '../src/lib/common/client';

const fetchMock = vi.fn();

function reply({ status, body, headers }: { status: number; body: unknown; headers?: Record<string, string> }) {
  fetchMock.mockResolvedValueOnce(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers }));
}

async function failure({ status, body, headers }: { status: number; body: unknown; headers?: Record<string, string> }): Promise<FathomApiError> {
  reply({ status, body, headers });
  try {
    await fathomClient.request({ token: 't', method: HttpMethod.GET, path: ['sites'], operation: 'list sites' });
  } catch (error) {
    if (error instanceof FathomApiError) {
      return error;
    }
    throw error;
  }
  throw new Error('expected a failure');
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fathomClient.request', () => {
  it('encodes every path segment and sends the auth and accept headers', async () => {
    reply({ status: 200, body: { ok: true } });
    await fathomClient.request({ token: 'secret', method: HttpMethod.GET, path: ['sites', 'AB/../x?y', 'events'], query: { name: 'a b', empty: '', skip: undefined }, operation: 'x' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.usefathom.com/v1/sites/AB%2F..%2Fx%3Fy/events?name=a+b');
    expect(init.headers).toEqual({ Authorization: 'Bearer secret', Accept: 'application/json' });
  });

  it('sends JSON bodies', async () => {
    reply({ status: 200, body: { id: '1' } });
    await fathomClient.request({ token: 't', method: HttpMethod.POST, path: ['sites'], body: { name: 'n' }, operation: 'x' });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"name":"n"}');
    expect(init.headers['Content-Type']).toBe('application/json');
  });

  it('maps 400 to a permission hint and keeps the vendor body in responseBody', async () => {
    const error = await failure({ status: 400, body: { error: 'You do not have permission' } });
    expect(error.status).toBe(400);
    expect(error.message).toContain('lacks permission');
    expect(error.message).toContain('You do not have permission');
    expect(error.responseBody).toEqual({ error: 'You do not have permission' });
    expect(Object.keys(error)).not.toContain('body');
  });

  it('maps 404', async () => {
    const error = await failure({ status: 404, body: { error: 'Not found' } });
    expect(error.message).toContain('not found, or the API token has no access');
  });

  it('maps 410', async () => {
    const error = await failure({ status: 410, body: { error: 'Gone' } });
    expect(error.message).toContain('retired');
  });

  it('maps 429 with Retry-After', async () => {
    const error = await failure({ status: 429, body: { error: { code: 'rate_limited', message: 'Slow down' } }, headers: { 'Retry-After': '30' } });
    expect(error.message).toContain('Retry after 30 seconds');
    expect(error.message).toContain('rate_limited: Slow down');
  });

  it('reads field errors', async () => {
    const error = await failure({ status: 422, body: { errors: { name: ['is required'] } } });
    expect(error.message).toContain('name: is required');
  });

  it('maps a timeout and warns that a write may have been applied', async () => {
    const timeout = new Error('timed out');
    timeout.name = 'TimeoutError';
    fetchMock.mockRejectedValueOnce(timeout);
    await expect(fathomClient.request({ token: 't', method: HttpMethod.POST, path: ['sites'], body: {}, operation: 'create the site' })).rejects.toThrow(/timed out.*may still have been applied/);
  });
});

describe('fathomClient.request body read', () => {
  it('maps a failure while reading the body and keeps the write warning', async () => {
    const broken = new Error('terminated');
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, headers: new Headers(), text: () => Promise.reject(broken) });
    await expect(fathomClient.request({ token: 't', method: HttpMethod.POST, path: ['sites'], body: {}, operation: 'create the site' })).rejects.toThrow(/network error occurred \(terminated\).*may still have been applied/);
  });
});

describe('fathomClient.listAll', () => {
  it('pages with starting_after until has_more is false', async () => {
    reply({ status: 200, body: { has_more: true, data: [{ id: 'A' }, { id: 'B' }] } });
    reply({ status: 200, body: { has_more: false, data: [{ id: 'C' }] } });
    const items = await fathomClient.listAll<{ id: string }>({ token: 't', path: ['sites'], operation: 'list', cursorOf: (item) => item.id });
    expect(items.map((item) => item.id)).toEqual(['A', 'B', 'C']);
    expect(String(fetchMock.mock.calls[1][0])).toContain('starting_after=B');
  });

  it('stops with a clear error when paging runs past its time budget', async () => {
    const now = vi.spyOn(Date, 'now');
    let clock = 0;
    now.mockImplementation(() => clock);
    fetchMock.mockImplementation(async () => {
      clock += 15_000;
      return new Response(JSON.stringify({ has_more: true, data: [{ id: `S${clock}` }] }), { status: 200 });
    });
    await expect(
      fathomClient.listAll<{ id: string }>({ token: 't', path: ['sites'], operation: 'list sites', cursorOf: (item) => item.id }),
    ).rejects.toThrow('took longer than 40 seconds after 3 items');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    now.mockRestore();
  });
});

describe('fathomClient vendor errors', () => {
  it('shows the message of an error object inside a field error list', async () => {
    const error = await failure({ status: 422, body: { errors: { name: [{ message: 'is too long' }] } } });
    expect(error.message).toContain('name: is too long');
    expect(error.message).not.toContain('[object Object]');
  });
});

describe('fathomInput', () => {
  it('normalises ISO and date-only values', () => {
    expect(fathomInput.normaliseDateTime({ value: '2024-01-01T00:00:00.000000Z', label: 'Date From', endOfDay: false })).toBe('2024-01-01 00:00:00');
    expect(fathomInput.normaliseDateTime({ value: '2024-01-01T10:30', label: 'Date From', endOfDay: false })).toBe('2024-01-01 10:30:00');
    expect(fathomInput.normaliseDateTime({ value: '2024-12-31', label: 'Date To', endOfDay: true })).toBe('2024-12-31 23:59:59');
    expect(fathomInput.normaliseDateTime({ value: '2024-12-31 08:00:00', label: 'Date To', endOfDay: true })).toBe('2024-12-31 08:00:00');
    expect(fathomInput.normaliseDateTime({ value: '', label: 'Date To', endOfDay: true })).toBeUndefined();
    expect(() => fathomInput.normaliseDateTime({ value: 'yesterday', label: 'Date From', endOfDay: false })).toThrow(/Date From must look like/);
  });

  it('validates filters', () => {
    expect(fathomInput.parseFilters([{ property: 'pathname', operator: 'is', value: '/blog' }])).toBe('[{"property":"pathname","operator":"is","value":"/blog"}]');
    expect(fathomInput.parseFilters('[{"property":"utm_source","operator":"is not","value":5}]')).toBe('[{"property":"utm_source","operator":"is not","value":"5"}]');
    expect(() => fathomInput.parseFilters({ property: 'pathname' })).toThrow(/must be an array/);
    expect(fathomInput.parseFilters({})).toBeUndefined();
    expect(fathomInput.parseTimezone(' Europe/London ')).toBe('Europe/London');
    expect(() => fathomInput.parseTimezone('Mars/Base')).toThrow(/not a valid IANA time zone/);
    expect(() => fathomInput.parseTimezone('+05:00')).toThrow(/not a valid IANA time zone/);
    expect(fathomInput.parseTimezone('europe/london')).toBe('Europe/London');
    expect(fathomInput.parseTimezone('utc')).toBe('UTC');
    expect(fathomInput.parseTimezone('Asia/Kolkata')).toBe('Asia/Kolkata');
    expect(() => fathomInput.parseTimezone('GMT+2')).toThrow(/not a valid IANA time zone/);
    expect(fathomInput.parseFilters('null')).toBeUndefined();
    expect(fathomInput.parseLimit({ value: '10.0', max: 1000, label: 'Limit' })).toBe('10');
    expect(fathomInput.parseFilters('{}')).toBeUndefined();
    expect(() => fathomInput.parseLimit({ value: '0x10', max: 1000, label: 'Limit' })).toThrow(/whole number/);
    expect(fathomInput.parseFilters('   ')).toBeUndefined();
    expect(fathomInput.parseLimit({ value: '  ', max: 1000, label: 'Limit' })).toBeUndefined();
    expect(() => fathomInput.parseFilters([{ property: 'pathname', operator: 'equals', value: '/' }])).toThrow(/invalid "operator"/);
    expect(() => fathomInput.parseFilters([{ property: 'pathname', operator: 'is' }])).toThrow(/needs a "value"/);
    expect(() => fathomInput.parseFilters('not json')).toThrow(/JSON array/);
    expect(() => fathomInput.parseFilters([{ property: 'pathname', operator: 'is', value: '  ' }])).toThrow(/empty "value"/);
  });

  it('accepts legacy string field grouping and rejects browser_version', () => {
    expect(fathomInput.parseFieldGrouping('pathname')).toBe('pathname');
    expect(fathomInput.parseFieldGrouping(['pathname', 'browser'])).toBe('pathname,browser');
    expect(() => fathomInput.parseFieldGrouping('browser_version')).toThrow(/no longer supported/);
    expect(() => fathomInput.parseFieldGrouping(['nope'])).toThrow(/not valid/);
  });

  it('validates limits', () => {
    expect(fathomInput.parseLimit({ value: 1000, max: 1000, label: 'Limit' })).toBe('1000');
    expect(() => fathomInput.parseLimit({ value: 1001, max: 1000, label: 'Limit' })).toThrow(/between 1 and 1000/);
    expect(() => fathomInput.parseLimit({ value: 0, max: 100, label: 'Limit' })).toThrow();
    expect(() => fathomInput.parseLimit({ value: true, max: 100, label: 'Limit' })).toThrow(/whole number/);
  });
});
