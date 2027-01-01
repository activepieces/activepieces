import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { omnihrAuth } from '../src/lib/auth';

const PASSWORD = 'pt-secret-password';
const USERNAME = 'pt_user@example.com';
const credentials = { username: USERNAME, password: PASSWORD, origin: 'https://acme.omnihr.co' };
const API_TOKEN = 'omni_pat_test';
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

function validate(auth: object = credentials) {
  return omnihrAuth.validate?.(Object.assign(Object.create(null), { auth, server }));
}

function generateToken(auth: object = credentials) {
  return omnihrAuth.refresh?.generate(Object.assign(Object.create(null), { auth, server }));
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

describe('omnihr api token', () => {
  it('is accepted without a request, even when a password is set', async () => {
    const fetchMock = stubLogin({ status: 401, body: '{}' });

    await expect(validate({ ...credentials, apiToken: API_TOKEN })).resolves.toEqual({ valid: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is used as a non-expiring access token without a login request', async () => {
    const fetchMock = stubLogin({ status: 200, body: '{}' });

    await expect(generateToken({ ...credentials, apiToken: ` ${API_TOKEN}\n` })).resolves.toEqual({ access_token: API_TOKEN, expires_in: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falls back to the username and password when blank', async () => {
    const accessExp = Math.floor(Date.now() / 1000) + 3600;
    const fetchMock = stubLogin({ status: 200, body: JSON.stringify({ access: 'jwt', access_exp: String(accessExp) }) });

    await expect(generateToken({ ...credentials, apiToken: ' ' })).resolves.toMatchObject({ access_token: 'jwt' });
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.omnihr.co/api/v1/auth/token/');
  });

  it.each([{}, { apiToken: ' ' }, { username: USERNAME }, { password: PASSWORD }])('is required unless both username and password are set: %o', async (auth) => {
    const fetchMock = stubLogin({ status: 200, body: '{}' });

    await expect(validate({ ...auth, origin: credentials.origin })).resolves.toMatchObject({ valid: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
