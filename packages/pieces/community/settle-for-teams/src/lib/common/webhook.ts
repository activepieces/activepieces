import { HttpMethod } from '@activepieces/pieces-common';
import { settleRequest } from './client';

export async function subscribeWebhook(params: {
  auth: string;
  event: string;
  webhookUrl: string;
}): Promise<{ id: string }> {
  return settleRequest<{ id: string }>({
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
  await settleRequest({
    auth: params.auth,
    method: HttpMethod.DELETE,
    path: `/v1/webhooks/subscribe/${encodeURIComponent(params.subscriptionId)}`,
  });
}
