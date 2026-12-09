import { createHmac, timingSafeEqual } from 'crypto';
import { HttpMethod } from '@activepieces/pieces-common';
import { Store } from '@activepieces/pieces-framework';
import { castmagicApi, CastmagicApiError } from './client';

export const castmagicWebhooks = { enable, disable, receive, flatEvent };

async function enable({
  apiKey,
  store,
  webhookUrl,
  event,
}: {
  apiKey: string;
  store: Store;
  webhookUrl: string;
  event: string;
}): Promise<void> {
  await disable({ apiKey, store });
  const created = await castmagicApi.call({
    apiKey,
    method: HttpMethod.POST,
    path: '/webhooks',
    body: { url: webhookUrl, event },
  });
  const webhook = castmagicApi.isRecord(created) && castmagicApi.isRecord(created['webhook']) ? created['webhook'] : {};
  const id = castmagicApi.text(webhook['id']);
  const secret = castmagicApi.text(webhook['secret']);
  if (id === undefined || secret === undefined) {
    throw new Error('Castmagic created no webhook, or returned it without its signing secret.');
  }
  await store.put(STORE_KEY, { id, secret });
}

async function disable({ apiKey, store }: { apiKey: string; store: Store }): Promise<void> {
  const webhook = await readWebhook({ store });
  if (webhook === null) {
    return;
  }
  try {
    await castmagicApi.call({
      apiKey,
      method: HttpMethod.DELETE,
      path: `/webhooks/${encodeURIComponent(webhook.id)}`,
    });
  } catch (error) {
    if (!(error instanceof CastmagicApiError) || error.status !== 404) {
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
  spaceId,
}: {
  store: Store;
  payload: IncomingWebhook;
  event: string;
  spaceId: string | undefined;
}): Promise<Record<string, unknown> | null> {
  const webhook = await readWebhook({ store });
  const given = payload.headers[SIGNATURE_HEADER];
  const rawBody = payload.rawBody;
  if (webhook === null || typeof rawBody !== 'string' || typeof given !== 'string') {
    return null;
  }
  const expected = `sha256=${createHmac('sha256', webhook.secret).update(rawBody).digest('hex')}`;
  const givenBytes = Buffer.from(given);
  const expectedBytes = Buffer.from(expected);
  if (givenBytes.length !== expectedBytes.length || !timingSafeEqual(givenBytes, expectedBytes)) {
    return null;
  }
  const body = parseJson(rawBody);
  if (!castmagicApi.isRecord(body) || body['event'] !== event || typeof body['id'] !== 'string') {
    return null;
  }
  const flat = flatEvent(body);
  if (spaceId !== undefined && flat['space_id'] !== spaceId) {
    return null;
  }
  const seen = castmagicApi.strings(await store.get<unknown>(SEEN_KEY));
  if (seen.includes(body['id'])) {
    return null;
  }
  await store.put(SEEN_KEY, [...seen, body['id']].slice(-SEEN_LIMIT));
  return flat;
}

function flatEvent(event: Record<string, unknown>): Record<string, unknown> {
  return {
    event_id: event['id'] ?? null,
    event: event['event'] ?? null,
    created_at: event['created_at'] ?? null,
    ...(castmagicApi.isRecord(event['data']) ? flatten({ value: event['data'], prefix: '' }) : {}),
  };
}

function flatten({ value, prefix }: { value: Record<string, unknown>; prefix: string }): Record<string, unknown> {
  return Object.entries(value).reduce<Record<string, unknown>>(
    (flat, [key, item]) => ({
      ...flat,
      ...(castmagicApi.isRecord(item) ? flatten({ value: item, prefix: `${prefix}${key}_` }) : { [`${prefix}${key}`]: item }),
    }),
    {}
  );
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function readWebhook({ store }: { store: Store }): Promise<{ id: string; secret: string } | null> {
  const value = await store.get<unknown>(STORE_KEY);
  if (!castmagicApi.isRecord(value) || typeof value['id'] !== 'string' || typeof value['secret'] !== 'string') {
    return null;
  }
  return { id: value['id'], secret: value['secret'] };
}

const STORE_KEY = 'castmagic_webhook';
const SEEN_KEY = 'castmagic_seen_events';
const SEEN_LIMIT = 50;
const SIGNATURE_HEADER = 'x-castmagic-signature';

type IncomingWebhook = { rawBody?: unknown; headers: Record<string, string> };
