import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, createMockActionContext } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { successFactorsCustomApiCall } from '../src/lib/actions/custom-api-call';

const CUSTOM_AUTH: AppConnectionType.CUSTOM_AUTH = AppConnectionType.CUSTOM_AUTH;

const AUTH = {
  type: CUSTOM_AUTH,
  access_token: 'token-1',
  props: {
    api_server_url: 'https://api4.successfactors.com',
    company_id: 'ACME',
    client_id: 'API-KEY-123',
    user_id: 'sfadmin',
    private_key: 'unused',
    certificate: undefined,
  },
};

function runCustomApiCall({ url, headers = {} }: { url: string; headers?: Record<string, string> }) {
  return successFactorsCustomApiCall.run({
    ...createMockActionContext({
      propsValue: { url: { url }, method: HttpMethod.GET, headers, queryParams: {} },
    }),
    auth: AUTH,
  });
}

function mockSend() {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { d: {} } });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Custom API Call request guards', () => {
  it('passes a TLS-verifying dispatcher', async () => {
    const send = mockSend();
    await runCustomApiCall({ url: '/PerPerson' });
    const [, options] = send.mock.calls[0];
    expect(options?.dispatcher).toBeDefined();
    expect(options?.dispatcher).not.toBeNull();
  });

  it('redacts request bodies in errors and does not follow redirects', async () => {
    const send = mockSend();
    await runCustomApiCall({ url: '/PerPerson' });
    const [request] = send.mock.calls[0];
    expect(request.redactBodyInErrors).toBe(true);
    expect(request.followRedirects).toBe(false);
  });

  it('resolves a relative path under /odata/v2', async () => {
    const send = mockSend();
    await runCustomApiCall({ url: "User('admin')" });
    expect(send.mock.calls[0][0].url).toBe("https://api4.successfactors.com/odata/v2/User('admin')");
  });

  it('refuses another host before any request', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest');
    await expect(runCustomApiCall({ url: 'https://attacker.example.com/odata/v2/User' })).rejects.toThrow(
      'Custom API Call URL',
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('sets the bearer header and ignores a user-supplied Authorization header', async () => {
    const send = mockSend();
    await runCustomApiCall({ url: '/PerPerson', headers: { Authorization: 'Bearer other', 'X-Custom': 'yes' } });
    expect(send.mock.calls[0][0].headers).toMatchObject({
      Authorization: 'Bearer token-1',
      'X-Custom': 'yes',
    });
  });
});
