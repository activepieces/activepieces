import { HttpMethod } from '@activepieces/pieces-common';
import { stripeClient } from './client';
import type { StripeAuthValue } from './types';

async function subscribeWebhook({
  auth,
  eventName,
  webhookUrl,
}: {
  auth: StripeAuthValue;
  eventName: string;
  webhookUrl: string;
}): Promise<{ id: string }> {
  return await stripeClient.request<{ id: string }>({
    auth,
    method: HttpMethod.POST,
    path: '/webhook_endpoints',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: {
      'enabled_events[]': eventName,
      url: webhookUrl,
    },
    query: {},
  });
}

async function unsubscribeWebhook({
  auth,
  webhookId,
}: {
  auth: StripeAuthValue;
  webhookId: string;
}): Promise<void> {
  await stripeClient.request<unknown>({
    auth,
    method: HttpMethod.DELETE,
    path: `/webhook_endpoints/${webhookId}`,
  });
}

export const stripeApi = { subscribeWebhook, unsubscribeWebhook };
