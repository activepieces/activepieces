import { createHmac, timingSafeEqual } from 'crypto';
import { Store } from '@activepieces/pieces-framework';
import { happyScribeApi } from './client';
import { happyScribeRows } from './rows';

export const happyScribeWebhooks = { receive, forget, flatEvent };

async function receive({
  store,
  payload,
  event,
  secret,
}: {
  store: Store;
  payload: IncomingWebhook;
  event: string;
  secret: unknown;
}): Promise<Record<string, unknown> | null> {
  const rawBody = payload.rawBody;
  const key = happyScribeApi.text(secret);
  const plain = header({ headers: payload.headers, name: 'x-webhook-signature' });
  if (typeof rawBody !== 'string' || key === undefined || plain === undefined) {
    return null;
  }
  if (!same({ given: plain, expected: `sha256=${digest({ key, input: rawBody })}` })) {
    return null;
  }
  const stamped = header({ headers: payload.headers, name: 'x-happyscribe-signature' });
  if (stamped !== undefined) {
    const timestamp = /(?:^|,)t=(\d+)/.exec(stamped)?.[1];
    const given = /(?:^|,)v1=([0-9a-f]+)/.exec(stamped)?.[1];
    if (timestamp === undefined || given === undefined || !same({ given, expected: digest({ key, input: `${timestamp}.${rawBody}` }) })) {
      return null;
    }
  }
  const body = parseJson(rawBody);
  if (!happyScribeApi.isRecord(body) || body['type'] !== event || typeof body['id'] !== 'string') {
    return null;
  }
  const seen = happyScribeApi.strings(await store.get<unknown>(SEEN_KEY));
  if (seen.includes(body['id'])) {
    return null;
  }
  await store.put(SEEN_KEY, [...seen, body['id']].slice(-SEEN_LIMIT));
  return flatEvent(body);
}

async function forget({ store }: { store: Store }): Promise<void> {
  await store.delete(SEEN_KEY);
}

function flatEvent(event: Record<string, unknown>): Record<string, unknown> {
  const data = happyScribeApi.isRecord(event['data']) ? event['data'] : {};
  return {
    event_id: event['id'] ?? null,
    event_type: event['type'] ?? null,
    event_created_at: event['created_at'] ?? null,
    ...happyScribeRows.meeting(data['object']),
  };
}

function header({ headers, name }: { headers: Record<string, unknown>; name: string }): string | undefined {
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
  return typeof found === 'string' ? found.trim() : undefined;
}

function digest({ key, input }: { key: string; input: string }): string {
  return createHmac('sha256', key).update(input).digest('hex');
}

function same({ given, expected }: { given: string; expected: string }): boolean {
  const givenBytes = Buffer.from(given);
  const expectedBytes = Buffer.from(expected);
  return givenBytes.length === expectedBytes.length && timingSafeEqual(givenBytes, expectedBytes);
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const SEEN_KEY = 'happy_scribe_seen_events';
const SEEN_LIMIT = 200;

type IncomingWebhook = { rawBody?: unknown; headers: Record<string, unknown> };
