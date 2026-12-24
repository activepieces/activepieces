import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { talkable } from '../src';
import { talkableAuth } from '../src/lib/common/auth';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('talkableAuth', () => {
  it('keeps the connection field names and hides the key', () => {
    expect(talkableAuth.props.site.type).toBe('SHORT_TEXT');
    expect(talkableAuth.props.api_key.type).toBe('SECRET_TEXT');
  });

  it('is the connection of the piece', () => {
    expect(talkable.auth).toBe(talkableAuth);
  });

  it('accepts a key that can list the campaigns of the site', async () => {
    respond({ status: 200, body: { ok: true, result: { campaigns: [] } } });

    expect(await validate()).toEqual({ valid: true });
    expect(fetchMock.mock.calls[0][0]).toBe('https://www.talkable.com/api/v2/campaigns?site_slug=my-site');
  });

  it.each([
    ['public key', 'You are not allowed to make this request.'],
    ['key without the read scope', 'This API key is not authorized for `api:read`.'],
  ])('accepts a %s, because other actions can use it', async (_name, message) => {
    respond({ status: 401, body: { ok: false, error_message: message } });

    expect(await validate()).toEqual({ valid: true });
  });

  it.each([
    ['invalid key', 401, 'Invalid `api_key`.', 'Check the API key and the site ID.'],
    ['unknown site', 400, 'No site found by `site_slug`.', 'Check the site ID.'],
    ['unclaimed sandbox', 401, sandboxMessage(), sandboxMessage()],
  ])('rejects an %s', async (_name, status, message, expected) => {
    respond({ status, body: { ok: false, error_message: message } });

    expect(await validate()).toEqual({ valid: false, error: expect.stringContaining(expected) });
  });

  it.each([
    [429, { ok: false, error_message: 'Too many requests.' }],
    [503, '<html>Service unavailable</html>'],
    [400, { ok: false, error_message: 'Another problem.' }],
  ])('throws on HTTP %i, because the key is not proven bad', async (status, body) => {
    respond({ status, body });

    await expect(validate()).rejects.toThrow(String(status));
  });

  it('throws on a network error', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(validate()).rejects.toThrow('fetch failed');
  });
});

function validate() {
  return talkableAuth.validate?.({
    auth: { site: 'my-site', api_key: 'key-1' },
    server: { apiUrl: '', publicUrl: '', mintOidcToken: async () => '' },
  });
}

function respond({ status, body }: { status: number; body: unknown }): void {
  fetchMock.mockImplementation(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
}

function sandboxMessage(): string {
  return 'This Talkable sandbox has no owner yet. Until the owner claims it, the API takes only invite redemptions.';
}
