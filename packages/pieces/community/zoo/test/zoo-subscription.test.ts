import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { updateUserAction } from '../src/lib/actions/users/update-user.action';
import { zooSubscription } from '../src/lib/common/zoo-subscription';

afterEach(() => {
  vi.restoreAllMocks();
});

const request = { token: 't', method: HttpMethod.PUT, path: '/user/payment/subscriptions', plan: 'pro' };
const checkout = (status: string) => ({ invoice_id: 'in_1', status });

describe('zooSubscription.change', () => {
  test.each([
    { billingPeriod: undefined, body: { modeling_app: 'pro' } },
    { billingPeriod: 'yearly', body: { modeling_app: 'pro', pay_annually: true } },
    { billingPeriod: 'monthly', body: { modeling_app: 'pro', pay_annually: false } },
  ])('sends $body', async ({ billingPeriod, body }) => {
    const send = mockBody({ modeling_app: { name: 'pro' } });
    await zooSubscription.change({ ...request, billingPeriod });
    expect(send.mock.calls[0][0].body).toEqual(body);
  });

  test.each(['requires_action', 'declined', 'canceled'])('fails on a %s checkout without showing the secret', async (status) => {
    mockBody({ modeling_app: { name: 'free' }, action_client_secret: 'pi_secret', checkout: checkout(status) });
    const error = await zooSubscription.change(request).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).not.toContain('pi_secret');
  });

  test('fails when Zoo returns a secret but no checkout', async () => {
    mockBody({ modeling_app: { name: 'free' }, action_client_secret: 'pi_secret' });
    await expect(zooSubscription.change(request)).rejects.toThrow('extra card check');
  });

  test.each(['processing', 'activated'])('returns a %s checkout without a secret', async (status) => {
    mockBody({ modeling_app: { name: 'pro' }, action_client_secret: null, checkout: checkout(status) });
    expect(await zooSubscription.change(request)).toEqual({ modeling_app: { name: 'pro' }, checkout: checkout(status) });
  });
});

describe('Update User', () => {
  test.each([
    { name: 'Jane van Doe', body: { first_name: 'Jane', last_name: 'van Doe', image: '' } },
    { name: ' Jane ', body: { first_name: 'Jane', image: '' } },
  ])('sends $body', async ({ name, body }) => {
    const send = mockBody({});
    await runUpdateUser({ name, email: undefined });
    expect(send.mock.calls[0][0].body).toEqual(body);
  });

  test('fails when only an email is given', async () => {
    const send = mockBody({});
    await expect(runUpdateUser({ name: undefined, email: 'a@example.com' })).rejects.toThrow('Nothing to update');
    expect(send).not.toHaveBeenCalled();
  });
});

function runUpdateUser(propsValue: { name: string | undefined; email: string | undefined }) {
  return updateUserAction.run({
    ...createMockActionContext<typeof updateUserAction.props>({ propsValue }),
    auth: { type: AppConnectionType.SECRET_TEXT, secret_text: 't' },
  });
}

function mockBody(body: unknown) {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body });
}
