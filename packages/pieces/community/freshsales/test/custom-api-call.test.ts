import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { freshsalesCustomApiCall } from '../src/lib/actions/custom-api-call';

const API = 'https://acme.myfreshworks.com/crm/sales/api';

afterEach(() => {
  vi.restoreAllMocks();
});

function run({ url, propsValue, write }: { url: string; propsValue?: Record<string, unknown>; write?: unknown }): Promise<unknown> {
  return freshsalesCustomApiCall.run(
    Object.assign(Object.create(null), {
      auth: { type: AppConnectionType.BASIC_AUTH, username: 'acme', password: ' key_test ' },
      propsValue: { method: HttpMethod.GET, url: { url }, headers: {}, queryParams: {}, ...propsValue },
      files: { write },
    }),
  );
}

function mockHttp({ headers, body }: { headers?: Record<string, string>; body?: unknown } = {}) {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: headers ?? {}, body: body ?? {} });
}

describe('freshsales custom api call', () => {
  test('sends a relative path to the account API with the key and redacted error bodies', async () => {
    const sendRequest = mockHttp();
    await run({ url: '/contacts/16000123456' });
    const [request] = sendRequest.mock.calls[0];
    expect(request.url).toBe(`${API}/contacts/16000123456`);
    expect(request.headers).toEqual({ Authorization: 'Token token=key_test' });
    expect(request.redactBodyInErrors).toBe(true);
  });

  test.each([`${API}/contacts/1`, 'https://acme.myfreshworks.com/crm/sales/settings'])('sends the full URL %s', async (url) => {
    const sendRequest = mockHttp();
    await run({ url });
    expect(sendRequest.mock.calls[0][0].url).toBe(url);
  });

  test.each([
    'https://evil.example.com/crm/sales/api/contacts',
    'http://acme.myfreshworks.com/crm/sales/api/contacts',
    'https://acme.myfreshworks.com.evil.example.com/crm/sales/api/contacts',
    'https://user@acme.myfreshworks.com/crm/sales/api/contacts',
    '//evil.example.com/crm/sales/api/contacts',
    '\\\\evil.example.com/contacts',
  ])('refuses %s', async (url) => {
    const sendRequest = mockHttp();
    await expect(run({ url })).rejects.toThrow('The URL must be on https://acme.myfreshworks.com');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  test('drops a user Authorization header in any case and keeps the others', async () => {
    const sendRequest = mockHttp();
    await run({ url: '/contacts', propsValue: { headers: { aUtHoRiZaTiOn: 'Token token=stolen', 'X-Extra': '1' } } });
    expect(sendRequest.mock.calls[0][0].headers).toEqual({ Authorization: 'Token token=key_test', 'X-Extra': '1' });
  });

  test('keeps every query parameter and joins arrays with a comma', async () => {
    const sendRequest = mockHttp();
    await run({ url: '/search', propsValue: { queryParams: { authorization: 'yes', include: ['contact', 'deal'] } } });
    expect(sendRequest.mock.calls[0][0].queryParams).toEqual({ authorization: 'yes', include: 'contact,deal' });
  });

  test('passes Follow redirects through, and leaves it unset when a saved step has none', async () => {
    const sendRequest = mockHttp();
    await run({ url: '/contacts' });
    await run({ url: '/contacts', propsValue: { followRedirects: true } });
    await run({ url: '/contacts', propsValue: { followRedirects: false } });
    expect(sendRequest.mock.calls.map(([request]) => request.followRedirects)).toEqual([undefined, true, false]);
  });

  test('uploads a file part with the content type of its name', async () => {
    const sendRequest = mockHttp();
    const data = [{ fieldName: 'file', fieldType: 'file', fileFieldValue: { filename: 'quote.pdf', data: Buffer.from('pdf') } }];
    await run({ url: '/documents', propsValue: { method: HttpMethod.POST, body_type: 'form_data', body: { data } } });
    const body: unknown = sendRequest.mock.calls[0][0].body;
    const file = body instanceof FormData ? body.get('file') : undefined;
    expect(file instanceof Blob ? file.type : undefined).toBe('application/pdf');
  });

  test('writes a binary response to a named file and returns the headers', async () => {
    const headers = { 'content-type': 'application/pdf' };
    mockHttp({ headers, body: Buffer.from('pdf') });
    const write = vi.fn().mockResolvedValue('file://output.pdf');
    const result = await run({ url: '/documents/1', propsValue: { response_is_binary: true }, write });
    expect(write).toHaveBeenCalledWith({ fileName: 'output.pdf', data: Buffer.from('pdf') });
    expect(result).toEqual({ status: 200, headers, body: 'file://output.pdf' });
  });

  test('with failsafe on, an HTTP error returns the real request body', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError('[redacted]', { status: 400, responseBody: { message: 'bad' } }));
    const propsValue = { method: HttpMethod.POST, body_type: 'json', body: { data: { name: 'Jane' } }, failsafe: true };
    await expect(run({ url: '/contacts', propsValue })).resolves.toEqual({
      response: { status: 400, body: { message: 'bad' } },
      request: { body: { name: 'Jane' } },
    });
  });

  test('a failing request throws, or returns an output with failsafe on', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('socket hang up'));
    await expect(run({ url: '/contacts' })).rejects.toThrow('socket hang up');
    await expect(run({ url: '/contacts', propsValue: { failsafe: true } })).resolves.toMatchObject({ response: { status: 0 } });
  });
});
