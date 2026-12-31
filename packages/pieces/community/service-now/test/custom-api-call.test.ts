import { httpClient } from '@activepieces/pieces-common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customApiCallAction } from '../src/lib/actions/custom-api-call';

const sendRequest = vi.spyOn(httpClient, 'sendRequest');

function run({ url, instanceUrl = 'https://dev12345.service-now.com' }: { url: string; instanceUrl?: string }) {
  const context = {
    auth: { type: 'CUSTOM_AUTH', props: { instanceUrl, username: 'admin', password: 'secret' } },
    propsValue: { method: 'GET', url: { url } },
    files: { write: async () => '' },
  };
  return Reflect.apply(customApiCallAction.run, customApiCallAction, [context]);
}

describe('ServiceNow custom API call', () => {
  beforeEach(() => {
    sendRequest.mockResolvedValue({ status: 200, headers: {}, body: {} });
  });

  afterEach(() => {
    sendRequest.mockReset();
  });

  it.each([
    'https://evil.example.com/api',
    'HTTPS://evil.example.com/api',
    '//evil.example.com/api',
    'http://dev12345.service-now.com/api',
    'https://dev12345.service-now.com.evil.example.com/api',
    'https://user:pass@dev12345.service-now.com/api',
  ])('rejects %s', async (url) => {
    await expect(run({ url })).rejects.toThrow('The URL must be on https://dev12345.service-now.com');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('allows a full URL on the instance host', async () => {
    await run({ url: 'https://dev12345.service-now.com/api/now/table/incident' });

    expect(sendRequest.mock.calls[0][0].url).toBe('https://dev12345.service-now.com/api/now/table/incident');
  });

  it('allows a relative path', async () => {
    await run({ url: '/api/now/table/incident' });

    expect(sendRequest.mock.calls[0][0].url).toBe('https://dev12345.service-now.com/api/now/table/incident');
  });

  it('treats an instance URL without a scheme as https', async () => {
    await run({
      url: 'https://dev12345.service-now.com/api/now/table/incident',
      instanceUrl: 'dev12345.service-now.com',
    });

    expect(sendRequest).toHaveBeenCalledTimes(1);
  });
});
