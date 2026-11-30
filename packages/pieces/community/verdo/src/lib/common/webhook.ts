import { HttpMethod } from '@activepieces/pieces-common';
import { verdoRequest } from './client';

export async function subscribeWebhook(params: {
  auth: string;
  event: string;
  webhookUrl: string;
}): Promise<{ subscription_id: string }> {
  return verdoRequest<{ subscription_id: string }>({
    auth: params.auth,
    method: HttpMethod.POST,
    path: '/v1/webhooks/subscribe',
    body: {
      event: params.event,
      target_url: params.webhookUrl,
    },
  });
}

export async function unsubscribeWebhook(params: {
  auth: string;
  subscriptionId: string;
}): Promise<void> {
  await verdoRequest({
    auth: params.auth,
    method: HttpMethod.DELETE,
    path: `/v1/webhooks/${encodeURIComponent(params.subscriptionId)}`,
  });
}
