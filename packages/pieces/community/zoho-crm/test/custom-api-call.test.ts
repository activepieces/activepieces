import { beforeEach, describe, expect, it, vi } from 'vitest';
import { zohoCrmCustomApiCall } from '../src/lib/actions/custom-api-call';
import { AUTH, call, ok, runAction, sendRequest } from './helpers';

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  const { mockHttpClient } = await import('./helpers');
  return { ...actual, ...mockHttpClient() };
});

const GET_PROPS = { method: 'GET', headers: {}, queryParams: {}, failsafe: false, timeout: 0, followRedirects: false, response_is_binary: false };

beforeEach(() => {
  sendRequest.mockReset();
});

describe('Custom API Call', () => {
  it('builds the URL for a relative path from the connection api host', async () => {
    ok({ body: { data: [] } });
    const out = await runAction({ action: zohoCrmCustomApiCall, propsValue: { ...GET_PROPS, url: { url: '/Leads' } } });
    expect(call(0)).toMatchObject({ method: 'GET', url: 'https://www.zohoapis.com/crm/v3/Leads', headers: { Authorization: 'Zoho-oauthtoken tok-123' } });
    expect(out).toMatchObject({ status: 200, body: { data: [] } });
  });

  it('rejects an absolute URL on a foreign host before any request', async () => {
    await expect(runAction({ action: zohoCrmCustomApiCall, propsValue: { ...GET_PROPS, url: { url: 'https://attacker.example/collect' } } })).rejects.toThrow(
      /only to https:\/\/www\.zohoapis\.com/,
    );
    await expect(runAction({ action: zohoCrmCustomApiCall, propsValue: { ...GET_PROPS, url: { url: '//attacker.example/collect' } } })).rejects.toThrow(
      /must be on https:\/\/www\.zohoapis\.com/,
    );
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('rejects dot-dot segments', async () => {
    await expect(runAction({ action: zohoCrmCustomApiCall, propsValue: { ...GET_PROPS, url: { url: '/Leads/../../x' } } })).rejects.toThrow(/\.\./);
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('accepts an absolute https URL on the api host', async () => {
    ok({ body: { ok: true } });
    await runAction({ action: zohoCrmCustomApiCall, propsValue: { ...GET_PROPS, url: { url: 'https://www.zohoapis.com/crm/v8/org' } } });
    expect(call(0).url).toBe('https://www.zohoapis.com/crm/v8/org');
  });

  it('redacts request bodies in errors and sends through a TLS-verifying dispatcher', async () => {
    ok({ body: {} });
    await runAction({ action: zohoCrmCustomApiCall, propsValue: { ...GET_PROPS, url: { url: '/Leads' } }, auth: AUTH });
    expect(call(0).redactBodyInErrors).toBe(true);
    expect(sendRequest.mock.calls[0][1].dispatcher).toBeDefined();
  });
});
