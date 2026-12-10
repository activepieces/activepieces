import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { constantContactCustomApiCallAction } from '../src/lib/actions/custom-api-call';
import { ccTransport } from '../src/lib/common/client';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('custom api call', () => {
  test('has no Follow redirects option, because redirects are never followed with the token', () => {
    expect(Object.keys(constantContactCustomApiCallAction.props)).not.toContain('followRedirects');
  });

  test('with failsafe on, a failing request returns an output instead of failing the step', async () => {
    vi.spyOn(ccTransport, 'getDispatcher').mockResolvedValue(undefined);
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('socket hang up'));
    const run = (failsafe: boolean) =>
      constantContactCustomApiCallAction.run(
        Object.assign(Object.create(null), {
          auth: { access_token: 'test-token' },
          propsValue: { method: HttpMethod.GET, url: { url: '/contact_lists' }, headers: {}, queryParams: {}, failsafe },
          files: {},
        }),
      );
    await expect(run(false)).rejects.toThrow('socket hang up');
    await expect(run(true)).resolves.toBeDefined();
  });

  test('writes a binary response to a file named by its content type', async () => {
    vi.spyOn(ccTransport, 'getDispatcher').mockResolvedValue(undefined);
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: { 'content-type': 'application/pdf' }, body: Buffer.from('pdf') });
    const write = vi.fn(async ({ fileName }: { fileName: string }) => `file://${fileName}`);
    const output = await constantContactCustomApiCallAction.run(
      Object.assign(Object.create(null), {
        auth: { access_token: 'test-token' },
        propsValue: { method: HttpMethod.GET, url: { url: '/reports/x' }, headers: {}, queryParams: {}, response_is_binary: true, failsafe: false },
        files: { write },
      }),
    );
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'output.pdf' }));
    expect(output).toEqual({ status: 200, headers: { 'content-type': 'application/pdf' }, body: 'file://output.pdf' });
  });

  test('sends an empty form_data text field instead of dropping it', async () => {
    vi.spyOn(ccTransport, 'getDispatcher').mockResolvedValue(undefined);
    const sendRequest = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
    await constantContactCustomApiCallAction.run(
      Object.assign(Object.create(null), {
        auth: { access_token: 'test-token' },
        propsValue: {
          method: HttpMethod.POST,
          url: { url: '/contacts' },
          headers: {},
          queryParams: {},
          body_type: 'form_data',
          body: { data: [{ fieldName: 'note', fieldType: 'text', textFieldValue: '' }] },
          failsafe: false,
        },
        files: {},
      }),
    );
    const body = sendRequest.mock.calls[0][0].body;
    expect(body).toBeInstanceOf(FormData);
    expect(body instanceof FormData ? body.get('note') : null).toBe('');
  });

  test('sends the token only to api.cc.email/v3 through the verified TLS dispatcher with redacted bodies', async () => {
    const dispatcher = { name: 'verified-tls-agent' };
    vi.spyOn(ccTransport, 'getDispatcher').mockResolvedValue(dispatcher);
    const sendRequest = vi.spyOn(httpClient, 'sendRequest');
    const seen: { url: string; authorization: string | null }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, init?: RequestInit) => {
        seen.push({ url: String(input), authorization: new Headers(init?.headers).get('authorization') });
        return new Response(JSON.stringify({ lists: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );
    const output = await constantContactCustomApiCallAction.run(
      Object.assign(Object.create(null), {
        auth: { access_token: 'test-token' },
        propsValue: { method: HttpMethod.GET, url: { url: '/contact_lists' }, headers: { Authorization: 'Bearer other' }, queryParams: {}, failsafe: false },
        files: {},
      }),
    );
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe('https://api.cc.email/v3/contact_lists');
    expect(seen[0].authorization).toBe('Bearer test-token');
    expect(sendRequest).toHaveBeenCalledWith(expect.objectContaining({ followRedirects: false, redactBodyInErrors: true }), { dispatcher });
    expect(output).toMatchObject({ status: 200 });
  });

  test.each(['https://evil.example.com/v3/contacts', 'https://api.cc.email.evil.io/v3/contacts', '//evil.example.com/v3/contacts', 'http://api.cc.email/v3/contacts', 'https://api.cc.email/v2/contacts', '/../contacts'])(
    'refuses %s without sending a request',
    async (url) => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      await expect(
        constantContactCustomApiCallAction.run(
          Object.assign(Object.create(null), {
            auth: { access_token: 'test-token' },
            propsValue: { method: HttpMethod.GET, url: { url }, headers: {}, queryParams: {} },
            files: {},
          }),
        ),
      ).rejects.toThrow();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});
