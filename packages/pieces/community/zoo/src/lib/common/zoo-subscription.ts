import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';

const billingPeriod = Property.StaticDropdown({
  displayName: 'Billing Period',
  description: 'Choose Yearly to be billed once a year. Empty leaves it to Zoo.',
  required: false,
  options: {
    options: [
      { label: 'Monthly', value: 'monthly' },
      { label: 'Yearly', value: 'yearly' },
    ],
  },
});

async function change({ token, method, path, plan, billingPeriod: period }: ChangeParams) {
  const { body } = await httpClient.sendRequest<Subscription>({
    method,
    url: `https://api.zoo.dev${path}`,
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: {
      modeling_app: plan,
      ...toPayAnnually(period),
    },
  });
  const status = body.checkout?.status;
  if (status === 'declined' || status === 'canceled') {
    throw new Error(`Zoo did not change the plan: the payment was ${status}. Check the payment method in your Zoo account, then run this step again.`);
  }
  if (status === 'requires_action' || (body.action_client_secret && status !== 'activated')) {
    throw new Error('Zoo has not changed the plan yet: the bank asks for an extra card check. Finish the payment in your Zoo account; running this step again does not complete it.');
  }
  return withoutSecret(body);
}

function withoutSecret(subscription: Subscription): Omit<Subscription, 'action_client_secret'> {
  const { action_client_secret: _secret, ...rest } = subscription;
  return rest;
}

function toPayAnnually(period: string | undefined): { pay_annually?: boolean } {
  switch (period) {
    case 'yearly':
      return { pay_annually: true };
    case 'monthly':
      return { pay_annually: false };
    default:
      return {};
  }
}

export const zooSubscription = { billingPeriod, change, withoutSecret };

type ChangeParams = {
  token: string;
  method: HttpMethod;
  path: string;
  plan: string;
  billingPeriod?: string;
};

type Subscription = {
  modeling_app?: unknown;
  action_client_secret?: string | null;
  action_type?: string | null;
  checkout?: { invoice_id: string; status: string } | null;
};
