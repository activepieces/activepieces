import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import '../src';
import { buildBaseUrl, freshserviceApiCall, freshserviceTransport } from '../src/lib/common/client';
import { freshserviceCustomApiCallAction } from '../src/lib/actions/custom-api-call';

const auth = { type: 'CUSTOM_AUTH', props: { domain: 'acme', api_key: 'key' } };

afterEach(() => {
  vi.restoreAllMocks();
});

function runCustomCall({ url, headers }: { url: string; headers?: Record<string, string> }): Promise<unknown> {
  return freshserviceCustomApiCallAction.run(
    Object.assign(Object.create(null), {
      auth,
      propsValue: { method: HttpMethod.GET, url: { url }, headers: headers ?? {}, queryParams: {}, failsafe: false },
      files: {},
    }),
  );
}

describe('transport', () => {
  it('sends API calls through the verified TLS dispatcher with redacted bodies and no redirects', async () => {
    const dispatcher = { name: 'verified-tls-agent' };
    vi.spyOn(freshserviceTransport, 'getDispatcher').mockResolvedValue(dispatcher);
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
    await freshserviceApiCall({ method: HttpMethod.GET, endpoint: 'tickets', auth });
    const [request, options] = send.mock.calls[0];
    expect(options).toEqual({ dispatcher });
    expect(request).toMatchObject({ followRedirects: false, redactBodyInErrors: true, url: 'https://acme.freshservice.com/api/v2/tickets' });
  });

  it('refuses a domain that would leave freshservice.com', () => {
    expect(() => buildBaseUrl('evil.com@acme')).toThrow('Enter your Freshservice subdomain');
    expect(() => buildBaseUrl('a b')).toThrow('Enter your Freshservice subdomain');
    expect(buildBaseUrl('https://Acme.freshservice.com/')).toBe('https://acme.freshservice.com/api/v2');
  });
});

describe('custom api call', () => {
  it('sends the key only to the connected account on the verified TLS dispatcher', async () => {
    const dispatcher = { name: 'verified-tls-agent' };
    vi.spyOn(freshserviceTransport, 'getDispatcher').mockResolvedValue(dispatcher);
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { tickets: [] } });
    await runCustomCall({ url: '/tickets', headers: { Authorization: 'Basic stolen' } });
    const [request, options] = send.mock.calls[0];
    expect(request.url).toBe('https://acme.freshservice.com/api/v2/tickets');
    expect(request.headers).toMatchObject({ Authorization: `Basic ${Buffer.from('key:X').toString('base64')}` });
    expect(request).toMatchObject({ followRedirects: false, redactBodyInErrors: true });
    expect(options).toEqual({ dispatcher });
  });

  it('refuses other hosts, other accounts and dot segments', async () => {
    vi.spyOn(freshserviceTransport, 'getDispatcher').mockResolvedValue(undefined);
    const send = vi.spyOn(httpClient, 'sendRequest');
    await expect(runCustomCall({ url: 'https://evil.example.com/api/v2/tickets' })).rejects.toThrow('must start with https://acme.freshservice.com/api/v2/');
    await expect(runCustomCall({ url: 'https://other.freshservice.com/api/v2/tickets' })).rejects.toThrow('must start with');
    await expect(runCustomCall({ url: '/tickets/../../x' })).rejects.toThrow('"." or ".."');
    expect(send).not.toHaveBeenCalled();
  });

  it('has no Follow redirects option', () => {
    expect(Object.keys(freshserviceCustomApiCallAction.props)).not.toContain('followRedirects');
  });
});

describe('input edges', () => {
  it('accepts a domain pasted with a port', () => {
    expect(buildBaseUrl('acme.freshservice.com:443')).toBe('https://acme.freshservice.com/api/v2');
  });
});
