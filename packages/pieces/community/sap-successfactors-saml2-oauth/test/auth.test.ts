import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { successFactorsAuth, successFactorsAuthHelpers } from '../src/lib/auth';
import { SuccessFactorsAuthProps } from '../src/lib/common/types';
import { testHelpers } from './helpers';

const keys = testHelpers.createRsaKeyPair();

const AUTH: SuccessFactorsAuthProps = {
  api_server_url: 'https://api4.successfactors.com',
  company_id: 'ACME',
  client_id: 'API-KEY-123',
  user_id: 'sfadmin',
  private_key: keys.privateKeyPkcs8Pem,
  certificate: undefined,
};

function tokenResponse(body: unknown) {
  return { status: 200, headers: {}, body };
}

function readForm(body: unknown): URLSearchParams {
  if (typeof body !== 'string') {
    throw new Error('expected a form-encoded string body');
  }
  return new URLSearchParams(body);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('generateSuccessFactorsToken', () => {
  it('posts a locally signed assertion to /oauth/token and never calls /oauth/idp', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(
      tokenResponse({ access_token: 'token-1', token_type: 'Bearer', expires_in: 86399 }),
    );

    await expect(successFactorsAuthHelpers.generateSuccessFactorsToken(AUTH)).resolves.toEqual({
      access_token: 'token-1',
      expires_in: 86399,
    });

    expect(send).toHaveBeenCalledTimes(1);
    const [request, options] = send.mock.calls[0];
    expect(request.method).toBe(HttpMethod.POST);
    expect(request.url).toBe('https://api4.successfactors.com/oauth/token');
    expect(request.headers).toEqual({
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    });
    expect(request.redactBodyInErrors).toBe(true);
    expect(request.followRedirects).toBe(false);
    expect(options?.dispatcher).toBeDefined();

    const form = readForm(request.body);
    expect([...form.keys()].sort()).toEqual(['assertion', 'client_id', 'company_id', 'grant_type']);
    expect(form.get('company_id')).toBe('ACME');
    expect(form.get('client_id')).toBe('API-KEY-123');
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:saml2-bearer');

    const xml = testHelpers.decodeAssertion(form.get('assertion') ?? '');
    expect(testHelpers.verifyAssertionSignature({ xml, publicKeyPem: keys.publicKeyPem })).toBe(true);
    expect(xml).toContain('Recipient="https://api4.successfactors.com/oauth/token"');
    expect(String(request.body)).not.toContain('PRIVATE KEY');
    expect(String(request.body)).not.toContain(encodeURIComponent(keys.privateKeyDerBase64.slice(40, 80)));
  });

  it('trims the connection fields before use', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(
      tokenResponse({ access_token: 'token-1', expires_in: '3600' }),
    );
    await successFactorsAuthHelpers.generateSuccessFactorsToken({
      ...AUTH,
      api_server_url: ' api4.successfactors.com/ ',
      company_id: ' ACME ',
      client_id: ' API-KEY-123 ',
      user_id: ' sfadmin ',
    });
    const form = readForm(send.mock.calls[0][0].body);
    expect(form.get('company_id')).toBe('ACME');
    expect(form.get('client_id')).toBe('API-KEY-123');
    expect(testHelpers.decodeAssertion(form.get('assertion') ?? '')).toContain('>sfadmin</saml2:NameID>');
  });

  it('rejects a bad private key before any request is sent', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest');
    await expect(
      successFactorsAuthHelpers.generateSuccessFactorsToken({ ...AUTH, private_key: 'nope' }),
    ).rejects.toThrow('Private Key');
    expect(send).not.toHaveBeenCalled();
  });

  it('rejects a non-SuccessFactors API server before any request is sent', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest');
    await expect(
      successFactorsAuthHelpers.generateSuccessFactorsToken({ ...AUTH, api_server_url: 'https://attacker.example.com' }),
    ).rejects.toThrow('API Server URL');
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    [{ access_token: '', expires_in: 3600 }, 'access_token'],
    [{ access_token: 'token', expires_in: 0 }, 'expires_in'],
    [{ access_token: 'token', expires_in: 'abc' }, 'expires_in'],
    ['not json', 'invalid token response'],
  ])('rejects the invalid token response %j', async (body, message) => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(tokenResponse(body));
    await expect(successFactorsAuthHelpers.generateSuccessFactorsToken(AUTH)).rejects.toThrow(message);
  });

  it('surfaces the SuccessFactors error without the request body', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError('[redacted]', {
        status: 401,
        responseBody: { errorMessage: 'OAUTH2_ERROR_UNABLE_TO_VERIFY_SAML_ASSERTION' },
      }),
    );
    const error = await successFactorsAuthHelpers.generateSuccessFactorsToken(AUTH).catch((e: unknown) => e);
    expect(String(error)).toContain('HTTP 401');
    expect(String(error)).toContain('OAUTH2_ERROR_UNABLE_TO_VERIFY_SAML_ASSERTION');
    expect(String(error)).not.toContain('assertion=');
  });
});

describe('successFactorsAuth.validate', () => {
  it('mints a token and checks it with GET /oauth/validate', async () => {
    const send = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce(tokenResponse({ access_token: 'token-1', expires_in: 86399 }))
      .mockResolvedValueOnce(tokenResponse({ access_token: 'token-1', token_type: 'Bearer', expires_in: 86000 }));

    await expect(successFactorsAuthHelpers.validateConnection(AUTH)).resolves.toEqual({ valid: true });

    const [request, options] = send.mock.calls[1];
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe('https://api4.successfactors.com/oauth/validate');
    expect(request.body).toBeUndefined();
    expect(request.authentication).toEqual({ type: 'BEARER_TOKEN', token: 'token-1' });
    expect(options?.dispatcher).toBeDefined();
  });

  it('returns valid: false with a credentials hint on 401', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError('[redacted]', { status: 401, responseBody: 'Unable to verify the signature of the SAML assertion.' }),
    );
    const result = await successFactorsAuthHelpers.validateConnection(AUTH);
    expect(result.valid).toBe(false);
    expect(result).toMatchObject({ error: expect.stringContaining('private key matches the X.509 certificate') });
  });

  it('returns valid: false with the local error for a bad key', async () => {
    const result = await successFactorsAuthHelpers.validateConnection({ ...AUTH, private_key: 'nope' });
    expect(result).toMatchObject({ valid: false, error: expect.stringContaining('Private Key') });
  });

  it('is wired as the CustomAuth validate and refresh callbacks', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(tokenResponse({ access_token: 'token-1', expires_in: 86399 }));
    expect(successFactorsAuth.validate).toBeDefined();
    await expect(successFactorsAuth.refresh?.generate({ auth: AUTH, server: { apiUrl: '', publicUrl: '' } })).resolves.toEqual({
      access_token: 'token-1',
      expires_in: 86399,
    });
  });
});

describe('successFactorsAuth.getConnectionIdentifier', () => {
  it('returns company and user', async () => {
    await expect(
      successFactorsAuth.getConnectionIdentifier?.({ auth: AUTH, server: { apiUrl: '', publicUrl: '' } }),
    ).resolves.toBe('ACME / sfadmin');
  });

  it('returns undefined instead of throwing on missing fields', async () => {
    await expect(
      successFactorsAuth.getConnectionIdentifier?.({ auth: { ...AUTH, company_id: '' }, server: { apiUrl: '', publicUrl: '' } }),
    ).resolves.toBeUndefined();
  });
});
