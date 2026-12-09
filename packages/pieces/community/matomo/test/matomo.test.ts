import { afterEach, describe, expect, test, vi } from 'vitest';
import { addAnnotationAction } from '../src/lib/actions/add-annotation';
import { matomoApi } from '../src/lib/api';
import { matomoAuth } from '../src/lib/auth';

const TOKEN = 'abc123token';
const AUTH = { domain: 'https://matomo.example.com/', tokenAuth: TOKEN, siteId: '3' };
const SITE = { idsite: 3, name: 'Shop', timezone: 'America/Los_Angeles' };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function matomo(answer: (method: string, query: URLSearchParams) => unknown, status = 200) {
  const seen: { url: URL; contentType: string; body: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      seen.push({ url, contentType: new Headers(init?.headers).get('content-type') ?? '', body: String(init?.body ?? '') });
      const body = answer(url.searchParams.get('method') ?? '', url.searchParams);
      const refused = typeof body === 'string' || (typeof body === 'object' && body !== null && 'result' in body);
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status: refused ? status : 200,
        headers: { 'content-type': typeof body === 'string' ? 'text/html' : 'application/json' },
      });
    }),
  );
  return seen;
}

function run(propsValue: Record<string, unknown>) {
  return addAnnotationAction.run({ auth: { type: 'CUSTOM_AUTH', props: AUTH }, propsValue } as never);
}

function validate(auth: typeof AUTH) {
  return matomoAuth.validate?.({ auth } as never);
}

describe('add annotation', () => {
  test('sends the token in a form body, never in the address', async () => {
    const seen = matomo(() => ({ idNote: 7 }));
    const result = await run({ note: 'Launch', date: '2026-12-07', starred: false });
    expect(result).toEqual({ success: true, data: { idNote: 7 } });
    expect(seen).toHaveLength(1);
    expect(seen[0].url.origin + seen[0].url.pathname).toBe('https://matomo.example.com/index.php');
    expect(seen[0].url.search).not.toContain(TOKEN);
    expect(seen[0].url.searchParams.has('token_auth')).toBe(false);
    expect(seen[0].contentType).toBe('application/x-www-form-urlencoded');
    expect(seen[0].body).toBe(`token_auth=${TOKEN}`);
    expect(Object.fromEntries(seen[0].url.searchParams)).toEqual({
      module: 'API',
      format: 'JSON',
      method: 'Annotations.add',
      idSite: '3',
      note: 'Launch',
      date: '2026-12-07',
      starred: '0',
    });
  });

  test('a picked site wins over the site of the connection, and starred is off unless asked', async () => {
    const seen = matomo(() => ({ idNote: 8 }));
    await run({ note: 'Launch', date: '2026-12-07', site_id: '9' });
    expect(seen[0].url.searchParams.get('idSite')).toBe('9');
    expect(seen[0].url.searchParams.get('starred')).toBe('0');
    await run({ note: 'Launch', date: '2026-12-07', starred: true });
    expect(seen[1].url.searchParams.get('starred')).toBe('1');
  });

  test('an empty date is today in the timezone of the site', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-08T05:00:00Z'), toFake: ['Date'] });
    const seen = matomo((method) => (method === 'SitesManager.getSiteFromId' ? SITE : { idNote: 9 }));
    await run({ note: 'Launch' });
    expect(seen.map((request) => request.url.searchParams.get('method'))).toEqual(['SitesManager.getSiteFromId', 'Annotations.add']);
    expect(seen[1].url.searchParams.get('date')).toBe('2026-12-07');
  });

  test.each([200, 401])('a Matomo error sent with HTTP %i names the method and keeps the reason', async (status) => {
    matomo(() => ({ result: 'error', message: 'The current user is not allowed to add notes for site #3.' }), status);
    await expect(run({ note: 'Launch', date: '2026-12-07' })).rejects.toThrow(
      'Matomo Annotations.add failed: The current user is not allowed to add notes for site #3.',
    );
  });

  test('a failure that is not from Matomo never carries the token', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    matomo(() => 'Bad Gateway', 502);
    const failure = await run({ note: 'Launch', date: '2026-12-07' }).then(
      () => null,
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(Error);
    expect(String(failure)).toContain('502');
    expect(String(failure)).not.toContain(TOKEN);
  });
});

describe('date', () => {
  const now = new Date('2026-12-08T05:00:00Z');
  const pacific = 'America/Los_Angeles';

  test.each([
    ['2026-12-07', pacific, '2026-12-07'],
    [' 2026-12-07 ', pacific, '2026-12-07'],
    ['2026-12-07T23:30:00-08:00', pacific, '2026-12-07'],
    ['2026-12-08T07:30:00.000Z', pacific, '2026-12-07'],
    ['2026-12-08T07:30:00.000Z', 'UTC', '2026-12-08'],
    ['2026-12-08T07:30:00.000Z', 'UTC-8', '2026-12-07'],
    ['2026-12-07T20:00:00Z', 'UTC+5.5', '2026-12-08'],
    ['2026-12-07T23:30:00', pacific, '2026-12-07'],
    ['2026-12-07 23:30:00', 'UTC', '2026-12-07'],
    ['', pacific, '2026-12-07'],
    ['', 'UTC', '2026-12-08'],
    ['', 'Not/AZone', '2026-12-08'],
    ['yesterday', pacific, 'yesterday'],
  ])('%j for a site in %s is %s', (value, timezone, expected) => {
    expect(matomoApi.dateFor({ value, timezone, now })).toBe(expected);
  });
});

describe('address', () => {
  test.each([
    ['https://matomo.example.com', 'https://matomo.example.com/index.php'],
    ['https://matomo.example.com/', 'https://matomo.example.com/index.php'],
    [' https://example.com/matomo// ', 'https://example.com/matomo/index.php'],
    ['https://matomo.example.com/index.php', 'https://matomo.example.com/index.php'],
  ])('%j becomes %s', (domain, expected) => {
    expect(matomoApi.apiUrl(domain)).toBe(expected);
  });
});

describe('connection check', () => {
  test('passes for a token that is a real user and can see the site', async () => {
    const seen = matomo((method) => (method === 'UsersManager.userExists' ? { value: false } : SITE));
    expect(await validate(AUTH)).toEqual({ valid: true });
    expect(seen.map((request) => request.url.searchParams.get('method'))).toEqual(['UsersManager.userExists', 'SitesManager.getSiteFromId']);
    expect(seen[1].url.searchParams.get('idSite')).toBe('3');
    expect(seen.every((request) => request.body === `token_auth=${TOKEN}`)).toBe(true);
  });

  test('fails for a token Matomo treats as anonymous', async () => {
    matomo(() => ({ result: 'error', message: 'You must be logged in to access this functionality.' }), 401);
    const result = await validate(AUTH);
    expect(result).toMatchObject({ valid: false });
    expect(result && 'error' in result ? result.error : '').toContain('Matomo did not accept this token');
  });

  test('fails when the user of the token cannot see the site', async () => {
    matomo(
      (method) =>
        method === 'UsersManager.userExists'
          ? { value: false }
          : { result: 'error', message: "You can't access this resource as it requires 'view' access for the website id = 3." },
      401,
    );
    const result = await validate(AUTH);
    expect(result && 'error' in result ? result.error : '').toContain('This token cannot see site 3');
  });

  test('fails when the site does not exist', async () => {
    matomo((method) => (method === 'UsersManager.userExists' ? { value: false } : []));
    const result = await validate(AUTH);
    expect(result && 'error' in result ? result.error : '').toContain('There is no site with ID 3');
  });

  test('fails when the address does not answer like Matomo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    matomo(() => 'Not Found', 404);
    const result = await validate(AUTH);
    expect(result && 'error' in result ? result.error : '').toContain('Could not reach the Matomo API at https://matomo.example.com/index.php');
  });
});
