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

  it('bounds the token refresh request well under the 60-second refresh job limit', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(tokenResponse({ access_token: 'token-1', expires_in: 60 }));
    await successFactorsAuthHelpers.generateSuccessFactorsToken(AUTH);
    expect(send.mock.calls[0][0].timeout).toBe(successFactorsAuthHelpers.AUTH_REQUEST_TIMEOUT_MS);
    expect(successFactorsAuthHelpers.AUTH_REQUEST_TIMEOUT_MS).toBe(25_000);
  });

  it('refuses a private key pasted into the certificate field before any request', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest');
    const error = await successFactorsAuthHelpers
      .generateSuccessFactorsToken({ ...AUTH, certificate: keys.privateKeyDerBase64 })
      .catch((e: unknown) => e);
    expect(String(error)).toContain('looks like a private key');
    expect(send).not.toHaveBeenCalled();
  });

  it('embeds the certificate of the private key in the assertion', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(tokenResponse({ access_token: 'token-1', expires_in: 60 }));
    const certificatePem = testHelpers.createSelfSignedCertificatePem(keys.privateKeyPkcs8Pem);
    await successFactorsAuthHelpers.generateSuccessFactorsToken({ ...AUTH, certificate: certificatePem });
    const xml = testHelpers.decodeAssertion(readForm(send.mock.calls[0][0].body).get('assertion') ?? '');
    const body = certificatePem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
    expect(xml).toContain(`<ds:X509Certificate>${body}</ds:X509Certificate>`);
  });

  it.each([
    ['an RSA certificate of another key', () => testHelpers.createSelfSignedCertificatePem(testHelpers.createRsaKeyPair().privateKeyPkcs8Pem)],
    ['an EC certificate', () => testHelpers.TEST_CERTIFICATE_PEM],
  ])('refuses %s before any request, without echoing values', async (_label, certificate) => {
    const send = vi.spyOn(httpClient, 'sendRequest');
    const certificatePem = certificate();
    const error = await successFactorsAuthHelpers
      .generateSuccessFactorsToken({ ...AUTH, certificate: certificatePem })
      .catch((e: unknown) => e);
    expect(String(error)).toContain('X.509 Certificate does not belong to the Private Key');
    expect(String(error)).not.toContain(certificatePem.split('\n')[1]);
    expect(String(error)).not.toContain(keys.privateKeyDerBase64.slice(20, 60));
    expect(send).not.toHaveBeenCalled();
  });

  it('maps a token timeout to a clear message', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new DOMException('This operation was aborted', 'AbortError'));
    await expect(successFactorsAuthHelpers.generateSuccessFactorsToken(AUTH)).rejects.toThrow(
      'SAP SuccessFactors did not answer within 25 seconds',
    );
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
    expect(result).toEqual({
      valid: false,
      error:
        'SAP SuccessFactors rejected the connection. Check the company ID, API key, user ID, and that the private key matches the X.509 certificate registered for the OAuth client. (HTTP 401) SuccessFactors says: Unable to verify the signature of the SAML assertion.',
    });
  });

  it('returns a permission hint on 403 and keeps the key hint on 400', async () => {
    vi.spyOn(httpClient, 'sendRequest')
      .mockRejectedValueOnce(new HttpError('[redacted]', { status: 403, responseBody: 'Forbidden' }))
      .mockRejectedValueOnce(new HttpError('[redacted]', { status: 400, responseBody: 'Bad assertion' }));
    await expect(successFactorsAuthHelpers.validateConnection(AUTH)).resolves.toEqual({
      valid: false,
      error:
        'SAP SuccessFactors refused access. Check that the API user has the OData API and user read permissions. (HTTP 403) SuccessFactors says: Forbidden',
    });
    await expect(successFactorsAuthHelpers.validateConnection(AUTH)).resolves.toEqual({
      valid: false,
      error:
        'SAP SuccessFactors rejected the connection. Check the company ID, API key, user ID, and that the private key matches the X.509 certificate registered for the OAuth client. (HTTP 400) SuccessFactors says: Bad assertion',
    });
  });

  it('gives one advice on 401, without the saved-connection reconnect hint', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError('[redacted]', { status: 401, responseBody: {} }));
    const result = await successFactorsAuthHelpers.validateConnection(AUTH);
    const error = 'error' in result ? result.error : '';
    expect(error.match(/Check /g)).toHaveLength(1);
    expect(error).not.toContain('reconnect');
  });

  it('keeps both validate requests under the 60-second validation limit', async () => {
    const send = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce(tokenResponse({ access_token: 'token-1', expires_in: 86399 }))
      .mockResolvedValueOnce(tokenResponse({}));
    await successFactorsAuthHelpers.validateConnection(AUTH);
    const timeouts = send.mock.calls.map(([request]) => request.timeout ?? 0);
    expect(timeouts).toEqual([
      successFactorsAuthHelpers.AUTH_REQUEST_TIMEOUT_MS,
      successFactorsAuthHelpers.AUTH_REQUEST_TIMEOUT_MS,
    ]);
    expect(timeouts.reduce((sum, timeout) => sum + timeout, 0)).toBeLessThan(60_000);
    expect(timeouts.every((timeout) => timeout > 0)).toBe(true);
  });

  it('reports a validate timeout with the piece message', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new DOMException('This operation was aborted', 'AbortError'));
    const result = await successFactorsAuthHelpers.validateConnection(AUTH);
    expect(result).toEqual({ valid: false, error: expect.stringContaining('did not answer within 25 seconds') });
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
