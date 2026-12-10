import { describe, expect, it, vi, beforeEach } from 'vitest';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { customApiCallAction } from '../src/lib/actions/custom-api-call';

function runCall({ propsValue }: { propsValue: Record<string, unknown> }) {
  const context = { auth: { secret_text: ' key ' }, propsValue, files: { write: vi.fn() } };
  return Reflect.apply(customApiCallAction.run, undefined, [context]);
}

describe('custom-api-call', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('sends a relative path with the trimmed key, a TLS-checking dispatcher and redacted error bodies', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: [] });
    const output = await runCall({
      propsValue: { method: HttpMethod.GET, url: { url: '/image' }, headers: { 'X-API-Key': 'other', Accept: 'application/json' } },
    });
    expect(send.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.GET,
      url: 'https://api.alttextify.net/api/v1/image',
      headers: { 'X-API-Key': 'key', Accept: 'application/json' },
      redactBodyInErrors: true,
    });
    expect(send.mock.calls[0][1]?.dispatcher).toBeDefined();
    expect(output).toEqual({ status: 200, headers: {}, body: [] });
  });

  it('names a binary response file from its content type', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: { 'content-type': 'image/png' },
      body: Buffer.from([1, 2, 3]),
    });
    const write = vi.fn(async () => 'file-ref');
    const context = { auth: { secret_text: 'key' }, propsValue: { method: HttpMethod.GET, url: { url: '/image/x' }, response_is_binary: true }, files: { write } };
    const output = await Reflect.apply(customApiCallAction.run, undefined, [context]);
    expect(write.mock.calls[0][0]).toMatchObject({ fileName: 'output.png' });
    expect(output).toMatchObject({ status: 200, body: 'file-ref' });
  });

  it('sends JSON bodies, including a bare number, and joins array header values', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
    await runCall({ propsValue: { method: HttpMethod.POST, url: { url: 'image/url' }, body_type: 'json', body: { data: { image: 'x' } }, headers: { 'X-Tags': ['a', 'b'] } } });
    await runCall({ propsValue: { method: HttpMethod.POST, url: { url: 'image/url' }, body_type: 'json', body: { data: 5 } } });
    expect(send.mock.calls[0][0]).toMatchObject({ body: { image: 'x' }, headers: { 'X-Tags': 'a,b' } });
    expect(send.mock.calls[1][0].body).toBe('5');
  });

  it('returns a failsafe output with the request body redacted', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('boom'));
    const output = await runCall({ propsValue: { method: HttpMethod.POST, url: { url: '/image/url' }, body_type: 'json', body: { data: { secret: 's' } }, failsafe: true } });
    expect(JSON.stringify(output)).not.toContain('"s"');
  });

  it('requires a URL', async () => {
    await expect(runCall({ propsValue: { method: HttpMethod.GET, url: { url: ' ' } } })).rejects.toThrow('URL is required.');
  });

  it('builds a multipart body from text and file fields and drops a user Content-Type so the boundary is kept', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
    await runCall({
      propsValue: {
        method: HttpMethod.POST,
        url: { url: '/image/raw' },
        headers: { 'Content-Type': 'multipart/form-data', Accept: 'application/json' },
        body_type: 'form_data',
        body: {
          data: [
            { fieldName: 'lang', fieldType: 'text', textFieldValue: 'en' },
            { fieldName: 'empty', fieldType: 'text', textFieldValue: '' },
            { fieldName: 'image', fieldType: 'file', fileFieldValue: { filename: 'a.png', data: Buffer.from([1, 2]) } },
          ],
        },
      },
    });
    const request = send.mock.calls[0][0];
    expect(request.headers).toEqual({ Accept: 'application/json', 'X-API-Key': 'key' });
    expect(request.body).toBeInstanceOf(FormData);
    const form = request.body instanceof FormData ? request.body : new FormData();
    expect(form.get('lang')).toBe('en');
    expect(form.has('empty')).toBe(false);
    expect(form.get('image')).toBeInstanceOf(Blob);
  });

  it('sends no body for body_type none and passes an absolute URL and query params through', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
    await runCall({
      propsValue: {
        method: HttpMethod.POST,
        url: { url: 'https://api.alttextify.net/api/v1/image' },
        queryParams: { page: '2', tags: ['a', 'b'] },
        body_type: 'none',
        body: { data: { a: 1 } },
      },
    });
    expect(send.mock.calls[0][0]).toMatchObject({
      url: 'https://api.alttextify.net/api/v1/image',
      queryParams: { page: '2', tags: 'a,b' },
      body: undefined,
    });
  });
});
