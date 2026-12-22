import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { omnihrAuth } from '../src/lib/auth';

const PASSWORD = 'pt-secret-password';
const USERNAME = 'pt_user@example.com';
const credentials = { username: USERNAME, password: PASSWORD, origin: 'https://acme.omnihr.co' };
const server = { apiUrl: 'http://localhost:3000/', publicUrl: 'http://localhost:4200/' };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubLogin({ status, body }: { status: number; body: string }) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(body, { status, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function silenceConsoleError() {
  return vi.spyOn(console, 'error').mockImplementation(() => undefined);
}

function validate() {
  return omnihrAuth.validate?.(Object.assign(Object.create(null), { auth: credentials, server }));
}

function generateToken() {
  return omnihrAuth.refresh?.generate(Object.assign(Object.create(null), { auth: credentials, server }));
}

describe('omnihr connection check', () => {
  it('reports why the login failed without the username or password', async () => {
    stubLogin({ status: 401, body: JSON.stringify({ detail: 'You have entered an invalid email or password.' }) });
    silenceConsoleError();

    const result = await validate();

    expect(result).toEqual({
      valid: false,
      error: 'Authentication failed: You have entered an invalid email or password. (status 401)',
    });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
    expect(JSON.stringify(result)).not.toContain(USERNAME);
  });

  it('keeps the password out of the logged request error', async () => {
    stubLogin({ status: 401, body: JSON.stringify({ detail: 'You have entered an invalid email or password.' }) });
    const consoleError = silenceConsoleError();

    await validate();

    expect(consoleError).toHaveBeenCalled();
    expect(inspect(consoleError.mock.calls, { depth: 10 })).not.toContain(PASSWORD);
  });

  it('shows a plain-text error body as it came', async () => {
    stubLogin({ status: 403, body: 'Origin not allowed' });
    silenceConsoleError();

    await expect(validate()).resolves.toEqual({ valid: false, error: 'Authentication failed: Origin not allowed (status 403)' });
  });

  it('falls back to invalid credentials when the error has no body', async () => {
    stubLogin({ status: 500, body: '' });
    silenceConsoleError();

    await expect(validate()).resolves.toEqual({ valid: false, error: 'Authentication failed: Invalid credentials (status 500)' });
  });

  it('still sends the credentials to OmniHR and accepts a successful login', async () => {
    const fetchMock = stubLogin({ status: 200, body: JSON.stringify({ access: 'a', refresh: 'r', access_exp: '0', refresh_exp: '0' }) });

    await expect(validate()).resolves.toEqual({ valid: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.omnihr.co/api/v1/auth/token/');
    expect(JSON.parse(String(init.body))).toEqual({ username: USERNAME, password: PASSWORD });
  });
});

describe('omnihr token refresh', () => {
  it('fails without the password in the error or the log', async () => {
    stubLogin({ status: 401, body: JSON.stringify({ detail: 'You have entered an invalid email or password.' }) });
    const consoleError = silenceConsoleError();

    const error = await generateToken()?.catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect(inspect(error, { depth: 10 })).not.toContain(PASSWORD);
    expect(inspect(consoleError.mock.calls, { depth: 10 })).not.toContain(PASSWORD);
  });
});
