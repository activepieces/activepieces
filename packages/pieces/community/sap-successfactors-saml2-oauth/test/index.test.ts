import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, createMockActionContext } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sapSuccessFactorsSaml2Oauth } from '../src/index';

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

function customApiCall() {
  const action = sapSuccessFactorsSaml2Oauth.actions()['custom_api_call'];
  if (!action) {
    throw new Error('custom_api_call is not registered');
  }
  return action;
}

function runCustomApiCall(url: string) {
  return customApiCall().run({
    ...createMockActionContext({
      propsValue: { url: { url }, method: 'GET', headers: {}, queryParams: {} },
    }),
    auth: AUTH,
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('piece definition', () => {
  it('registers Get User and Custom API Call', () => {
    expect(Object.keys(sapSuccessFactorsSaml2Oauth.actions()).sort()).toEqual(['custom_api_call', 'get_user']);
  });
});

describe('Custom API Call', () => {
  it('sends a relative path to the OData V2 base with the bearer token', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { d: {} } });
    await runCustomApiCall("/User('admin')");
    const [request] = send.mock.calls[0];
    expect(request.url).toBe("https://api4.successfactors.com/odata/v2/User('admin')");
    expect(request.headers).toMatchObject({ Authorization: 'Bearer token-1' });
  });

  it('accepts the prefilled absolute base URL', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
    await runCustomApiCall('https://api4.successfactors.com/odata/v2/PerPerson');
    expect(send.mock.calls[0][0].url).toBe('https://api4.successfactors.com/odata/v2/PerPerson');
  });

  it.each([
    'https://attacker.example.com/odata/v2/User',
    'https://api4.successfactors.com.evil.io/odata/v2/User',
    'https://api4.successfactors.com/oauth/token',
    '../oauth/token',
  ])('never sends the token to %s', async (url) => {
    const send = vi.spyOn(httpClient, 'sendRequest');
    await expect(runCustomApiCall(url)).rejects.toThrow('Custom API Call URL');
    expect(send).not.toHaveBeenCalled();
  });
});
