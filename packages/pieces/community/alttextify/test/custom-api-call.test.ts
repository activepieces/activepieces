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

  it('requires a URL', async () => {
    await expect(runCall({ propsValue: { method: HttpMethod.GET, url: { url: ' ' } } })).rejects.toThrow('URL is required.');
  });
});
