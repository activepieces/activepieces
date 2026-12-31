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

function call({ url, ...rest }: { url: string } & Record<string, unknown>): Promise<unknown> {
  const base = createMockActionContext<InputPropertyMap>({
    propsValue: { method: 'GET', url: { url }, followRedirects: true, ...rest },
  });
  return Reflect.apply(customApiCall.run, customApiCall, [{ ...base, auth: { type: 'CUSTOM_AUTH', props: AUTH } }]);
}

function spySendRequest() {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('custom API call', () => {
  it.each([
    ['/v3/customers', 'https://my.clockodo.com/api/v3/customers'],
    ['https://my.clockodo.com/api/v3/users', 'https://my.clockodo.com/api/v3/users'],
  ])('sends %s with the key and without following redirects', async (url, expected) => {
    const sendRequest = spySendRequest();
    await call({ url });
    expect(sendRequest.mock.calls[0][0]).toMatchObject({
      url: expected,
      followRedirects: false,
      headers: {
        'X-ClockodoApiUser': 'me@example.org',
        'X-ClockodoApiKey': 'key-1',
        'X-Clockodo-External-Application': 'Acme;dev@acme.test',
        'Accept-Language': 'en',
      },
    });
  });

  it.each([
    'https://files.example.test/a.pdf',
    'http://files.example.test/a.pdf',
    'https://my.clockodo.com.evil.test/api',
    'https://notclockodo.com/api',
  ])('calls %s without anything from the connection', async (url) => {
    const sendRequest = spySendRequest();
    await call({ url, headers: { 'X-Own': '1' } });
    expect(sendRequest.mock.calls[0][0]).toMatchObject({ url, followRedirects: true });
    expect(sendRequest.mock.calls[0][0].headers).toEqual({ 'X-Own': '1' });
  });

  const REFUSED = [
    'http://my.clockodo.com/api/v3/users',
    'https://my.clockodo.com:8443/api',
    'https://user:pass@my.clockodo.com/api',
    '//evil.test/api',
    'https://',
    'ftp://files.example.test/a.pdf',
  ];

  it.each(REFUSED)('refuses %s and sends nothing', async (url) => {
    const sendRequest = spySendRequest();
    await expect(call({ url })).rejects.toThrow('Nothing was sent');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it.each(REFUSED)('returns the refusal of %s as output when Return Error as Output is on', async (url) => {
    const sendRequest = spySendRequest();
    await expect(call({ url, failsafe: true })).resolves.toMatchObject({
      response: { status: 0, body: expect.stringContaining('Nothing was sent') },
    });
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('passes the query and a JSON body on as the shared action does', async () => {
    const sendRequest = spySendRequest();
    await call({
      url: '/v3/customers',
      method: 'POST',
      queryParams: { page: '2' },
      body_type: 'json',
      body: { data: { name: 'Acme' } },
    });
    expect(sendRequest.mock.calls[0][0]).toMatchObject({ method: 'POST', queryParams: { page: '2' }, body: { name: 'Acme' } });
  });

  it('declares no output schema, so status, headers and body all show', () => {
    expect(customApiCall.outputSchema).toBeUndefined();
  });
});

describe('help text', () => {
  const actions = clockodo.actions();

  it.each(['customer', 'project', 'service', 'user'])('says that deleting a %s deletes recorded time too', (name) => {
    expect(Reflect.get(actions[`delete_${name}`].props['warning'], 'description')).toMatch(/(time entries|recorded times).*deleted too/);
    for (const action of [actions[`delete_${name}`], actions[`ai_delete_${name}`]]) {
      expect(action.aiMetadata?.description).toMatch(/together with all .*(time entries|recorded times)/);
    }
  });

  it('mentions the older checkboxes only on updates that have them', () => {
    for (const action of Object.values(actions).filter((a) => 'update_info' in a.props)) {
      const hasCheckbox = Object.values(action.props).some((prop) => prop.type === 'CHECKBOX' && Reflect.get(prop, 'advanced') === true);
      const banner = String(Reflect.get(action.props['update_info'], 'description'));
      expect(banner.includes('checkbox under Advanced'), action.name).toBe(hasCheckbox);
    }
    expect(Reflect.get(actions['update_entry'].props['update_info'], 'description')).toContain('resets billable');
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
