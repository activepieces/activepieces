import { Store } from '@activepieces/pieces-framework';
import { createHmac, timingSafeEqual } from 'crypto';
import { billionverifyApi, WebhookEvent } from './client';
import { flattenRecord, FlatRecord } from './output';

// Shared by both webhook triggers, so switching a flow from one to the other
// still finds the webhook the previous trigger registered.
const WEBHOOK_KEY = 'billionverify_webhook';

// Deliveries older than this are rejected to limit replays.
const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

type StoredWebhook = { id: string; secret: string };

type WebhookRequest = {
  body: unknown;
  rawBody?: unknown;
  headers: Record<string, string>;
};

async function enable({
  store,
  apiKey,
  url,
  event,
}: {
  store: Store;
  apiKey: string;
  url: string;
  event: WebhookEvent;
}): Promise<void> {
  // A republish disables the old trigger with errors ignored, so a failed
  // delete can leave its webhook behind. Remove it first to avoid duplicates.
  await disable({ store, apiKey });
  const webhook = await billionverifyApi.createWebhook({ apiKey, url, event });
  await store.put<StoredWebhook>(WEBHOOK_KEY, {
    id: webhook.id,
    secret: webhook.secret,
  });
}

async function disable({
  store,
  apiKey,
}: {
  store: Store;
  apiKey: string;
}): Promise<void> {
  const webhook = await store.get<StoredWebhook>(WEBHOOK_KEY);
  if (webhook?.id) {
    await billionverifyApi.deleteWebhook({ apiKey, id: webhook.id });
  }
  await store.delete(WEBHOOK_KEY);
}

function header(headers: Record<string, string>, name: string): string | undefined {
  const key = Object.keys(headers ?? {}).find((k) => k.toLowerCase() === name);
  return key ? headers[key] : undefined;
}

// X-Webhook-Signature is `sha256=` + HMAC-SHA256 hex of `{X-Webhook-Timestamp}.{raw body}`.
export function isValidSignature({
  secret,
  request,
  nowSeconds = Date.now() / 1000,
}: {
  secret: string | undefined;
  request: WebhookRequest;
  nowSeconds?: number;
}): boolean {
  const signature = header(request.headers, 'x-webhook-signature');
  const timestamp = header(request.headers, 'x-webhook-timestamp');
  const rawBody = request.rawBody;
  if (!secret || !signature || !timestamp || typeof rawBody !== 'string') {
    return false;
  }
  const age = Math.abs(nowSeconds - Number(timestamp));
  if (!Number.isFinite(age) || age > SIGNATURE_TOLERANCE_SECONDS) {
    return false;
  }
  const expected = `sha256=${createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex')}`;
  const received = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  return received.length === wanted.length && timingSafeEqual(received, wanted);
}

// Returns the flattened event, or nothing when the delivery is not a signed
// BillionVerify delivery of the expected event.
async function parseDelivery({
  store,
  request,
  event,
}: {
  store: Store;
  request: WebhookRequest;
  event: WebhookEvent;
}): Promise<FlatRecord[]> {
  const webhook = await store.get<StoredWebhook>(WEBHOOK_KEY);
  if (!isValidSignature({ secret: webhook?.secret, request })) {
    return [];
  }
  const body = request.body as {
    event?: string;
    timestamp?: string;
    data?: Record<string, unknown>;
  };
  if (body?.event !== event || !body.data) {
    return [];
  }
  return [toEventRecord({ event, timestamp: body.timestamp, data: body.data })];
}

export function toEventRecord({
  event,
  timestamp,
  data,
}: {
  event: WebhookEvent;
  timestamp: string | undefined;
  data: Record<string, unknown>;
}): FlatRecord {
  return {
    event,
    event_timestamp: timestamp ?? null,
    ...flattenRecord(data),
  };
}

export const billionverifyWebhook = { enable, disable, parseDelivery };
