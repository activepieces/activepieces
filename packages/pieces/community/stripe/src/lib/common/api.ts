import { HttpMethod } from '@activepieces/pieces-common';
import { stripeClient } from './client';
import { stripeUtils } from './utils';
import type {
  StripeAddress,
  StripeAuthValue,
  StripeInvoice,
  StripeList,
} from './types';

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

async function mergeCustomerAddress({
  auth,
  customerId,
  address,
}: {
  auth: StripeAuthValue;
  customerId: string;
  address: StripeAddress;
}): Promise<StripeAddress> {
  const customer = await stripeClient.request<{
    address: StripeAddress | null;
  }>({
    auth,
    method: HttpMethod.GET,
    path: `/customers/${customerId}`,
  });
  return { ...customer.address, ...address };
}

async function getInvoice({
  auth,
  invoiceId,
}: {
  auth: StripeAuthValue;
  invoiceId: string;
}): Promise<StripeInvoice> {
  const invoice = await stripeClient.request<StripeInvoice>({
    auth,
    method: HttpMethod.GET,
    path: `/invoices/${invoiceId}`,
  });
  const lines = [...invoice.lines.data];
  let hasMore = invoice.lines.has_more;
  for (let page = 0; hasMore && page < MAX_LINE_PAGES; page++) {
    const next = await stripeClient.request<StripeList<{ id: string }>>({
      auth,
      method: HttpMethod.GET,
      path: `/invoices/${invoiceId}/lines`,
      query: { limit: '100', starting_after: lines[lines.length - 1].id },
    });
    lines.push(...next.data);
    hasMore = next.has_more;
  }
  return {
    ...invoice,
    lines: { ...invoice.lines, data: lines, has_more: hasMore },
  };
}

async function refundAmount({
  auth,
  paymentIntentId,
  amount,
}: {
  auth: StripeAuthValue;
  paymentIntentId: string;
  amount: number;
}): Promise<number> {
  const paymentIntent = await stripeClient.request<{ currency: string }>({
    auth,
    method: HttpMethod.GET,
    path: `/payment_intents/${paymentIntentId}`,
  });
  return stripeUtils.toStripeAmount({
    amount,
    currency: paymentIntent.currency,
  });
}

export const stripeApi = {
  subscribeWebhook,
  unsubscribeWebhook,
  mergeCustomerAddress,
  getInvoice,
  refundAmount,
};

const MAX_LINE_PAGES = 50;
