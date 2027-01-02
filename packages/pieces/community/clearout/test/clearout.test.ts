import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import '../src/index';
import { clearoutCustomApiCall } from '../src/lib/actions/custom-api-call';
import { instantVerifyAction } from '../src/lib/actions/instant-verify';
import { clearoutAuth } from '../src/lib/auth';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('clearout verify email', () => {
  test('posts the email with the token and returns the data', async () => {
    const sendRequest = mockResponse({ data: { status: 'valid' } });
    await expect(
      instantVerifyAction.run(
        contextFor({ propsValue: { email: 'jane@example.com' } })
      )
    ).resolves.toStrictEqual({ success: true, data: { status: 'valid' } });
    expect(sendRequest.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.POST,
      url: 'https://api.clearout.io/v2/email_verify/instant',
      body: { email: 'jane@example.com' },
      headers: { Authorization: TOKEN },
    });
  });
});

describe('clearout custom api call', () => {
  test.each([
    ['/email_verify/getcredits', 'https://api.clearout.io/v2/email_verify/getcredits'],
    ['email_verify/getcredits', 'https://api.clearout.io/v2/email_verify/getcredits'],
    ['https://api.clearout.io/v2/email_verify/getcredits', 'https://api.clearout.io/v2/email_verify/getcredits'],
    ['https://eu.clearout.io/v2/email_verify/getcredits', 'https://eu.clearout.io/v2/email_verify/getcredits'],
  ])('sends %s with the token', async (url, expected) => {
    const sendRequest = mockResponse({});
    await callApi({ url });
    expect(sendRequest.mock.calls[0][0]).toMatchObject({
      url: expected,
      headers: { Authorization: TOKEN },
    });
  });

  test('never sends the token off clearout.io for a capitalised scheme', async () => {
    const sendRequest = mockResponse({});
    await callApi({ url: 'HTTPS://API.CLEAROUT.IO/v2/x' });
    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(new URL(sendRequest.mock.calls[0][0].url).hostname).toBe(
      'api.clearout.io'
    );
  });

  test.each([
    'https://example.com',
    'https://evilclearout.io',
    'https://clearout.io.evil.com',
    '  https://example.com',
  ])('calls %s without the token', async (url) => {
    const sendRequest = mockResponse({});
    await callApi({ url });
    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(sendRequest.mock.calls[0][0].headers).not.toHaveProperty(
      'Authorization'
    );
    expect(JSON.stringify(sendRequest.mock.calls[0][0])).not.toContain(TOKEN);
  });

  test.each([
    'http://api.clearout.io',
    'https://api.clearout.io:8443',
    'https://user:pw@api.clearout.io',
  ])('refuses %s without sending anything', async (url) => {
    const sendRequest = mockResponse({});
    await expect(callApi({ url })).rejects.toThrow('Nothing was sent.');
    await expect(
      callApi({ url, extra: { failsafe: true } })
    ).resolves.toMatchObject({
      response: {
        status: 0,
        body: expect.stringContaining('Nothing was sent.'),
      },
    });
    expect(sendRequest).not.toHaveBeenCalled();
  });
});

describe('clearout connection check', () => {
  test("shows Clearout's message for a refused token", async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError(
        {},
        {
          status: 401,
          responseBody: {
            status: 'failed',
            error: {
              code: 1000,
              message: 'Invalid API Token, please generate new token',
            },
          },
        }
      )
    );
    await expect(validateToken()).resolves.toStrictEqual({
      valid: false,
      error:
        'Clearout did not accept this API token (Invalid API Token, please generate new token). Create a new one in Clearout under Developer > API.',
    });
  });

  test('accepts a token that can read the credits', async () => {
    mockResponse({ data: { available_credits: 10 } });
    await expect(validateToken()).resolves.toStrictEqual({ valid: true });
  });
});

const TOKEN = 'token_test';

function mockResponse(body: unknown) {
  return vi
    .spyOn(httpClient, 'sendRequest')
    .mockResolvedValue({ status: 200, headers: {}, body });
}

function contextFor({ propsValue }: { propsValue: Record<string, unknown> }) {
  return Object.assign(Object.create(null), {
    auth: {
      type: AppConnectionType.CUSTOM_AUTH,
      props: { apiKey: TOKEN },
    },
    propsValue,
  });
}

function callApi({
  url,
  extra = {},
}: {
  url: string;
  extra?: Record<string, unknown>;
}) {
  return clearoutCustomApiCall.run(
    contextFor({ propsValue: { method: 'GET', url: { url }, ...extra } })
  );
}

function validateToken() {
  return clearoutAuth.validate?.(
    Object.assign(Object.create(null), { auth: { apiKey: TOKEN } })
  );
}
