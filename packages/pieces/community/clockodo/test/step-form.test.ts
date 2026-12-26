import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { createMockActionContext, InputPropertyMap } from '@activepieces/pieces-framework';
import { clockodo } from '../src';
import customApiCall from '../src/lib/actions/custom-api-call';

const AUTH = {
  email: 'me@example.org',
  token: 'key-1',
  company_name: 'Acme',
  company_email: 'dev@acme.test',
};

function call(url: string): Promise<unknown> {
  const base = createMockActionContext<InputPropertyMap>({
    propsValue: { method: 'GET', url: { url }, followRedirects: true },
  });
  return Reflect.apply(customApiCall.run, customApiCall, [{ ...base, auth: { type: 'CUSTOM_AUTH', props: AUTH } }]);
}

function spySendRequest() {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('custom API call host guard', () => {
  it.each([
    'https://evil.test',
    'http://my.clockodo.com',
    '//evil.test/api',
    'https://my.clockodo.com.evil.test/api',
    'https://user:pass@my.clockodo.com/api',
  ])('rejects %s without sending the key', async (url) => {
    const sendRequest = spySendRequest();
    await expect(call(url)).rejects.toThrow('The URL must start with https:// and be on clockodo.com');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it.each([
    ['/v3/customers', 'https://my.clockodo.com/api/v3/customers'],
    ['https://my.clockodo.com/api/v3/users', 'https://my.clockodo.com/api/v3/users'],
  ])('sends %s without following redirects', async (url, expected) => {
    const sendRequest = spySendRequest();
    await call(url);
    expect(sendRequest.mock.calls[0][0]).toMatchObject({ url: expected, followRedirects: false });
  });
});

describe('property groups', () => {
  const steps = [...Object.values(clockodo.actions()), ...Object.values(clockodo.triggers())];

  it('lists only existing, non-advanced props', () => {
    for (const step of steps) {
      for (const group of step.propertyGroups ?? []) {
        for (const key of group.props) {
          expect(Object.keys(step.props), `${step.name}.${key}`).toContain(key);
          expect(Reflect.get(step.props[key], 'advanced'), `${step.name}.${key}`).not.toBe(true);
        }
      }
    }
  });
});
