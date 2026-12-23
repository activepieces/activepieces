import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { pandadocCustomApiCall } from '../src/lib/actions/custom-api-call';
import { pandadocTransport } from '../src/lib/common/client';

afterEach(() => {
  vi.restoreAllMocks();
});

function run({ url, propsValue, write }: { url: string; propsValue?: Record<string, unknown>; write?: unknown }): Promise<unknown> {
  return pandadocCustomApiCall.run(
    Object.assign(Object.create(null), {
      auth: { type: AppConnectionType.SECRET_TEXT, secret_text: ' key_test ' },
      propsValue: { method: HttpMethod.GET, url: { url }, headers: {}, queryParams: {}, ...propsValue },
      files: { write },
    }),
  );
}

function mockHttp({ headers, body }: { headers?: Record<string, string>; body?: unknown } = {}) {
  const dispatcher = { name: 'verified-tls-agent' };
  vi.spyOn(pandadocTransport, 'getDispatcher').mockResolvedValue(dispatcher);
  const sendRequest = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: headers ?? {}, body: body ?? {} });
  return { dispatcher, sendRequest };
}

describe('pandadoc custom api call', () => {
  test('sends the key only to the API base through the verified TLS dispatcher, with redacted bodies and never a user Authorization', async () => {
    const { dispatcher, sendRequest } = mockHttp();
    await run({ url: '/documents', propsValue: { headers: { authorization: 'Bearer stolen', 'X-Extra': '1' } } });
    const [request, options] = sendRequest.mock.calls[0];
    expect(request.url).toBe('https://api.pandadoc.com/public/v1/documents');
    expect(request.headers).toEqual({ Authorization: 'API-Key key_test', 'X-Extra': '1' });
    expect(request.redactBodyInErrors).toBe(true);
    expect(options).toEqual({ dispatcher });
  });

  test('sends a full URL on another public API version', async () => {
    const { sendRequest } = mockHttp();
    await run({ url: 'https://api.pandadoc.com/public/v2/logs' });
    expect(sendRequest.mock.calls[0][0].url).toBe('https://api.pandadoc.com/public/v2/logs');
  });

  test.each([
    'https://evil.example.com/public/v1/documents',
    'http://api.pandadoc.com/public/v1/documents',
    'https://api.pandadoc.com.evil.example.com/public/v1/documents',
    'https://api.pandadoc.com/oauth2/access_token',
    'https://user@api.pandadoc.com/public/v1/documents',
    '//evil.example.com/public/v1/documents',
    '/documents/../../x',
    '/documents/%2e%2e/members',
  ])('refuses %s', async (url) => {
    const { sendRequest } = mockHttp();
    await expect(run({ url })).rejects.toThrow(/URL/);
    expect(sendRequest).not.toHaveBeenCalled();
  });

  test('passes Follow redirects through, and leaves it unset when a saved step has none', async () => {
    const { sendRequest } = mockHttp();
    await run({ url: '/documents' });
    await run({ url: '/documents', propsValue: { followRedirects: true } });
    await run({ url: '/documents', propsValue: { followRedirects: false } });
    expect(sendRequest.mock.calls.map(([request]) => request.followRedirects)).toEqual([undefined, true, false]);
  });

  test('writes a binary DOCX response as output.docx', async () => {
    mockHttp({
      headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
      body: Buffer.from('docx'),
    });
    const write = vi.fn().mockResolvedValue('file://output.docx');
    const result = await run({ url: '/documents/1/download', propsValue: { response_is_binary: true }, write });
    expect(write).toHaveBeenCalledWith({ fileName: 'output.docx', data: Buffer.from('docx') });
    expect(result).toMatchObject({ status: 200, body: 'file://output.docx' });
  });

  test('skips empty form text fields and file rows with no file, but sends a zero-byte file', async () => {
    const { sendRequest } = mockHttp();
    const data = [
      { fieldName: 'name', fieldType: 'text', textFieldValue: 'Deal' },
      { fieldName: 'empty', fieldType: 'text', textFieldValue: '' },
      { fieldName: 'missing', fieldType: 'file' },
      { fieldName: 'file', fieldType: 'file', fileFieldValue: { filename: 'blank.pdf', data: Buffer.alloc(0) } },
    ];
    await run({ url: '/documents', propsValue: { method: HttpMethod.POST, body_type: 'form_data', body: { data } } });
    const body: unknown = sendRequest.mock.calls[0][0].body;
    expect(body instanceof FormData ? [...body.keys()] : body).toEqual(['name', 'file']);
    const file = body instanceof FormData ? body.get('file') : undefined;
    expect(file instanceof Blob ? file.type : undefined).toBe('application/pdf');
  });

  test('with failsafe on, a failing request returns an output', async () => {
    vi.spyOn(pandadocTransport, 'getDispatcher').mockResolvedValue(undefined);
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('socket hang up'));
    await expect(run({ url: '/documents' })).rejects.toThrow('socket hang up');
    await expect(run({ url: '/documents', propsValue: { failsafe: true } })).resolves.toBeDefined();
  });
});
