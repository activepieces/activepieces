import { afterEach, describe, expect, it, vi } from 'vitest';
import { spotifyCustomApiCall } from '../src/lib/actions/custom-api-call';

type Seen = { url: string; authorization: string | null; dispatcher: unknown };

const AUTH = { access_token: 'TKN', data: {}, props: {} };
const files = { write: vi.fn() };

function stubFetch(): Seen[] {
  const seen: Seen[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit & { dispatcher?: unknown }) => {
      seen.push({
        url: String(input),
        authorization: new Headers(init?.headers).get('authorization'),
        dispatcher: init?.dispatcher,
      });
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    })
  );
  return seen;
}

function props(url: string) {
  return { url: { url }, method: 'GET', headers: { authorization: 'Bearer other', 'X-Id': 'a' }, queryParams: {}, failsafe: false };
}

function run(propsValue: Record<string, unknown>): Promise<unknown> {
  return Reflect.apply(spotifyCustomApiCall.run, undefined, [{ auth: AUTH, propsValue, files }]);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('custom api call', () => {
  it('sends through the TLS-checking dispatcher with the connection token', async () => {
    const seen = stubFetch();
    await run(props('/me/playlists'));
    const { Agent } = await import('undici');
    expect(seen[0].url).toBe('https://api.spotify.com/v1/me/playlists');
    expect(seen[0].authorization).toBe('Bearer TKN');
    expect(seen[0].dispatcher).toBeInstanceOf(Agent);
  });

  it('accepts a full URL on api.spotify.com and refuses any other host or scheme', async () => {
    const seen = stubFetch();
    await run(props('https://api.spotify.com/v1/me'));
    expect(seen[0].url).toBe('https://api.spotify.com/v1/me');
    await expect(run(props('https://evil.example/v1/me'))).rejects.toThrow('must be on https://api.spotify.com');
    await expect(run(props('http://api.spotify.com/v1/me'))).rejects.toThrow('must be on');
    await expect(run(props('https://user:pw@api.spotify.com/v1/me'))).rejects.toThrow('must be on');
    expect(seen).toHaveLength(1);
  });

  it('declares an output schema and the human audience', () => {
    expect(spotifyCustomApiCall.audience).toBe('human');
    expect(spotifyCustomApiCall.outputSchema?.fields.map((field) => field.key)).toContain('status');
  });
});
