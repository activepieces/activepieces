import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { farazsmsAuth } from './auth';

const BALANCE_URL = 'https://api.iranpayamak.com/ws/v1/account/balance';
const server = {
  apiUrl: 'http://127.0.0.1:4200/api/',
  publicUrl: 'http://127.0.0.1:4200/api/',
};

function validate(auth: { apiKey: string; lineNumber?: string }) {
  const validateAuth = farazsmsAuth.validate;
  if (validateAuth === undefined) {
    throw new Error('farazsmsAuth has no validate hook');
  }
  return validateAuth({ auth, server });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('farazsmsAuth.validate', () => {
  it('accepts a key when GET /ws/v1/account/balance succeeds with the Api-Key header', async () => {
    const sendRequest = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: {
        status: 'success',
        message: '',
        data: { balanceAmount: 12000, balanceCount: 40, details: [] },
      },
    });

    await expect(validate({ apiKey: 'test-key' })).resolves.toEqual({
      valid: true,
    });

    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(sendRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        method: HttpMethod.GET,
        url: BALANCE_URL,
        headers: {
          'Api-Key': 'test-key',
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
      }),
    );
  });

  it('rejects an empty API key without calling the API', async () => {
    const sendRequest = vi.spyOn(httpClient, 'sendRequest');

    await expect(validate({ apiKey: '   ' })).resolves.toEqual({
      valid: false,
      error: 'API key is required.',
    });
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('rejects a key the API refuses', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError(
        {},
        {
          status: 401,
          responseBody: { status: 'error', message: 'Unauthorized', data: null },
        },
      ),
    );

    await expect(validate({ apiKey: 'bad-key' })).resolves.toEqual({
      valid: false,
      error: 'Unauthorized',
    });
  });
});
