import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { lobstrIoAuth } from '../auth';
import { lobstrIoApi } from '../common';

export const getBalance = createAction({
  auth: lobstrIoAuth,
  name: 'get_balance',
  classification: 'READ',
  displayName: 'Get Balance',
  description: 'Gets the credits your lobstr.io account can spend, and its plan.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read the credits this lobstr.io account can spend now and its plan, with what one credit costs on it. Use it before a costly series of runs, or to say a cost in money (credits times plan_credit_price). Free.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    const balance = await lobstrIoApi.call<Balance>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/v2/balance',
    });
    const plan = Object.fromEntries(
      Object.entries(balance.plan ?? {})
        .filter(([, value]) => value === null || ['string', 'number', 'boolean'].includes(typeof value))
        .map(([key, value]) => [`plan_${key}`, value]),
    );
    return { credits: balance.credits, ...plan };
  },
});

type Balance = {
  credits: number;
  plan?: Record<string, unknown> | null;
};
