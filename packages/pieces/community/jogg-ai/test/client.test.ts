import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JoggAiError, joggAiClient } from '../src/lib/common/client';

function mockBody({ body }: { body: unknown }) {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('joggAiClient.request', () => {
  it('unwraps data on code 0 and sends the api key header', async () => {
    const spy = mockBody({ body: { code: 0, msg: 'Success', data: { remaining_quota: 42 } } });
    const data = await joggAiClient.request({
      apiKey: ' key ',
      method: HttpMethod.GET,
      path: '/v2/user/remaining_quota',
      op: 'get quota',
    });
    expect(data).toEqual({ remaining_quota: 42 });
    const sent = spy.mock.calls[0][0];
    expect(sent.url).toBe('https://api.jogg.ai/v2/user/remaining_quota');
    expect(sent.headers?.['x-api-key']).toBe('key');
  });

  it('maps a non-zero envelope code to a readable error', async () => {
    mockBody({ body: { code: 10105, msg: 'Invalid API key' } });
    const promise = joggAiClient.request({ apiKey: 'k', method: HttpMethod.GET, path: '/x', op: 'list voices' });
    await expect(promise).rejects.toThrow('JoggAI list voices failed (10105): Invalid API key');
    await expect(promise).rejects.toBeInstanceOf(JoggAiError);
  });

  it('includes the vendor message for known codes with extra detail', async () => {
    mockBody({ body: { code: 40000, msg: 'template_id is required' } });
    await expect(
      joggAiClient.request({ apiKey: 'k', method: HttpMethod.POST, path: '/x', op: 'create', body: {} })
    ).rejects.toThrow('JoggAI create failed (40000): Parameter error - template_id is required');
  });

  it('maps HTTP errors and keeps the vendor body out of the message fields', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError({}, { status: 404, responseBody: '404 page not found' })
    );
    const error = await joggAiClient
      .request({ apiKey: 'k', method: HttpMethod.GET, path: '/x', op: 'get video' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(JoggAiError);
    expect(error instanceof Error ? error.message : '').toBe('JoggAI get video failed (HTTP 404): 404 page not found');
  });

  it('warns that a POST may have been applied on a transport error', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('socket hang up'));
    await expect(
      joggAiClient.request({ apiKey: 'k', method: HttpMethod.POST, path: '/x', op: 'create video', body: {} })
    ).rejects.toThrow(/could not reach the JoggAI API \(socket hang up\)\. The request may still have been applied/);
  });

  it('does not add the applied warning on GET transport errors', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('timeout'));
    const error = await joggAiClient
      .request({ apiKey: 'k', method: HttpMethod.GET, path: '/x', op: 'get' })
      .catch((e: unknown) => e);
    expect(error instanceof Error ? error.message : '').not.toContain('may still have been applied');
  });

  it.each([
    ['does not repeat the known text', { code: 40000, msg: 'Parameter error: avatar_id is required' }, 'JoggAI op failed (40000): Parameter error: avatar_id is required'],
    ['names the wait on a rate limit', { code: 429, msg: 'Rate limit exceeded. Please try again later.', retryAfter: 37 }, 'JoggAI op failed (429): Rate limit exceeded (JoggAI allows 20 create requests a minute). Please try again later. Retry after 37 seconds.'],
    ['uses the singular for one second', { code: 1, msg: 'Wait', retryAfter: 1 }, 'Wait. Retry after 1 second.'],
    ['keeps the detail after a known first sentence', { code: 40000, msg: 'Parameter error. avatar_id is required' }, 'JoggAI op failed (40000): Parameter error. avatar_id is required'],
    ['drops HTML comments', '<h1>502</h1><!-- padding -->', 'JoggAI op failed: 502'],
    ['reads a nested error message', { code: 1, error: { message: 'Under repair' } }, 'JoggAI op failed (1): Under repair'],
    ['keeps comparison signs in plain text', 'size must be < 101 and > 0', 'JoggAI op failed: size must be < 101 and > 0'],
    ['keeps an unspaced comparison', 'need width<height and height>0', 'need width<height and height>0'],
    ['decodes numeric entities', '<p>key &#34;abc&#34; can&#x27;t</p>', 'key "abc" can\'t'],
    ['decodes an HTML page', '<p>You don&#39;t have access &amp; must log in</p>', "You don't have access & must log in"],
    ['reads message when msg is absent', { code: 1, message: 'Maintenance' }, 'Maintenance'],
  ])('%s', async (_name, body, message) => {
    mockBody({ body });
    await expect(joggAiClient.request({ apiKey: 'k', method: HttpMethod.GET, path: '/x', op: 'op' })).rejects.toThrow(message);
  });

  it('strips an HTML error page and warns on a gateway error after a write', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError({}, { status: 504, responseBody: '<html><head><style>b{}</style></head><body><h1>Gateway</h1> timeout</body></html>' })
    );
    await expect(
      joggAiClient.request({ apiKey: 'k', method: HttpMethod.POST, path: '/x', op: 'create video', body: {} })
    ).rejects.toThrow('JoggAI create video failed (HTTP 504): Gateway timeout. The request may still have been applied');
  });

  it.each([
    ['an unreadable answer', ''],
    ['a system error', { code: 50000, msg: 'System error' }],
  ])('warns that a write may have been applied after %s', async (_name, body) => {
    mockBody({ body });
    const send = (method: HttpMethod) => joggAiClient.request({ apiKey: 'k', method, path: '/x', op: 'create video' });
    await expect(send(HttpMethod.POST)).rejects.toThrow(/failed[^-]*\. The request may still have been applied/);
    await expect(send(HttpMethod.GET)).rejects.not.toThrow('may still have been applied');
  });

  it('warns after a system error sent with a 4xx status', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 400, responseBody: { code: 50000, msg: 'System error' } }));
    await expect(
      joggAiClient.request({ apiKey: 'k', method: HttpMethod.POST, path: '/x', op: 'create video', body: {} })
    ).rejects.toThrow('System error. The request may still have been applied');
  });

  it('names a timeout and the cause of a network failure', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    const read = () => joggAiClient.request({ apiKey: 'k', method: HttpMethod.GET, path: '/x', op: 'get' });
    spy.mockRejectedValue(new DOMException('This operation was aborted', 'AbortError'));
    await expect(read()).rejects.toThrow('JoggAI did not answer within 30 seconds.');
    spy.mockRejectedValue(new Error('fetch failed', { cause: { code: 'ENOTFOUND' } }));
    await expect(read()).rejects.toThrow('could not reach the JoggAI API (fetch failed: ENOTFOUND)');
  });

  it('never shows the API key when it has a character a header cannot carry', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    const error = await joggAiClient
      .request({ apiKey: 'secret\nkey', method: HttpMethod.GET, path: '/x', op: 'validate API key' })
      .catch((e: unknown) => e);
    expect(error instanceof Error ? error.message : '').toContain('Copy it again from the JoggAI dashboard');
    expect(error instanceof Error ? error.message : '').not.toContain('secret');
    expect(spy).not.toHaveBeenCalled();
  });

  it('refuses an id that JavaScript would round', () => {
    expect(() => joggAiClient.toIntegerId({ value: '90071992547409931', label: 'Avatar ID' })).toThrow('too long');
  });

  it('rejects non-numeric ids', () => {
    expect(() => joggAiClient.toIntegerId({ value: 'abc', label: 'Avatar ID' })).toThrow('Avatar ID must be a numeric');
    expect(joggAiClient.toIntegerId({ value: ' 12 ', label: 'Avatar ID' })).toBe(12);
  });
});
