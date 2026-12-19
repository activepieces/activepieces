import { createHmac, timingSafeEqual } from 'crypto';
import { HttpMethod } from '@activepieces/pieces-common';
import { Store } from '@activepieces/pieces-framework';
import { robinreachApi, RobinreachApiError } from './client';

export const robinreachWebhooks = { enable, disable, receive, flatEvent };

async function enable({
  apiKey,
  brandId,
  store,
  webhookUrl,
  event,
  description,
}: {
  apiKey: string;
  brandId: string | undefined;
  store: Store;
  webhookUrl: string;
  event: string;
  description: string;
}): Promise<void> {
  await disable({ apiKey, store });
  const endpointOf = (extra: Record<string, unknown>) =>
    robinreachApi.call({
      apiKey,
      method: HttpMethod.POST,
      path: '/webhook_endpoints',
      brandId,
      body: { url: webhookUrl, events: [event], description, ...extra },
    });
  const created =
    brandId === undefined
      ? await endpointOf({ all_brands: true }).catch((error: unknown) => {
          if (error instanceof RobinreachApiError && error.status === 403) {
            return endpointOf({});
          }
          throw error;
        })
      : await endpointOf({});
  const endpoint = robinreachApi.isRecord(created) ? created : {};
  const id = robinreachApi.text(endpoint['id']);
  const secret = robinreachApi.text(endpoint['secret']);
  if (id === undefined || secret === undefined) {
    throw new Error('RobinReach created no webhook, or returned it without its signing secret.');
  }
  await store.put(STORE_KEY, { id, secret });
}

async function disable({ apiKey, store }: { apiKey: string; store: Store }): Promise<void> {
  const webhook = await readWebhook({ store });
  if (webhook === null) {
    return;
  }
  try {
    await robinreachApi.call({
      apiKey,
      method: HttpMethod.DELETE,
      path: `/webhook_endpoints/${encodeURIComponent(webhook.id)}`,
    });
  } catch (error) {
    if (!(error instanceof RobinreachApiError) || error.status !== 404) {
      throw error;
    }
  }
  await store.delete(STORE_KEY);
  await store.delete(SEEN_KEY);
}

async function receive({
  store,
  payload,
  event,
}: {
  store: Store;
  payload: IncomingWebhook;
  event: string;
}): Promise<Record<string, unknown> | null> {
  const webhook = await readWebhook({ store });
  const header = payload.headers[SIGNATURE_HEADER];
  const rawBody = payload.rawBody;
  if (webhook === null || typeof rawBody !== 'string' || typeof header !== 'string') {
    return null;
  }
  const timestamp = /(?:^|,)t=(\d+)/.exec(header)?.[1];
  const given = /(?:^|,)v1=([0-9a-f]+)/.exec(header)?.[1];
  if (timestamp === undefined || given === undefined) {
    return null;
  }
  const expected = createHmac('sha256', webhook.secret).update(`${timestamp}.${rawBody}`).digest('hex');
  if (given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return null;
  }
  const body = payload.body;
  if (!robinreachApi.isRecord(body) || body['type'] !== event || typeof body['id'] !== 'string') {
    return null;
  }
  const seen = robinreachApi.strings(await store.get<unknown>(SEEN_KEY));
  if (seen.includes(body['id'])) {
    return null;
  }
  await store.put(SEEN_KEY, [...seen, body['id']].slice(-SEEN_LIMIT));
  return flatEvent(body);
}

function flatEvent(event: Record<string, unknown>): Record<string, unknown> {
  return {
    event_id: event['id'] ?? null,
    event_type: event['type'] ?? null,
    created_at: event['created_at'] ?? null,
    ...(robinreachApi.isRecord(event['data']) ? flatten({ value: event['data'], prefix: '' }) : {}),
  };
}

function flatten({ value, prefix }: { value: Record<string, unknown>; prefix: string }): Record<string, unknown> {
  return Object.entries(value).reduce<Record<string, unknown>>(
    (flat, [key, item]) => ({
      ...flat,
      ...(robinreachApi.isRecord(item) && !KEPT_WHOLE.includes(key)
        ? flatten({ value: item, prefix: `${prefix}${key}_` })
        : { [`${prefix}${key}`]: item }),
    }),
    {}
  );
}

async function readWebhook({ store }: { store: Store }): Promise<{ id: string; secret: string } | null> {
  const value = await store.get<unknown>(STORE_KEY);
  if (!robinreachApi.isRecord(value) || typeof value['id'] !== 'string' || typeof value['secret'] !== 'string') {
    return null;
  }
  return { id: value['id'], secret: value['secret'] };
}

const STORE_KEY = 'robinreach_webhook';
const SEEN_KEY = 'robinreach_seen_events';
const SEEN_LIMIT = 200;
const SIGNATURE_HEADER = 'x-robinreach-signature';
const KEPT_WHOLE = ['platform_options'];

type IncomingWebhook = { body: unknown; rawBody?: unknown; headers: Record<string, string> };
