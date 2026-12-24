import {
  HttpError,
  HttpMethod,
  QueryParams,
  httpClient,
} from '@activepieces/pieces-common';
import { createHmac, timingSafeEqual } from 'crypto';
import { DEDUPE_KEY_PROPERTY, Store } from '@activepieces/pieces-framework';

const BASE_URL = 'https://api.jogg.ai';
const MAX_SEEN_KEYS = 800;
const READ_TIMEOUT_MS = 30000;
const WRITE_TIMEOUT_MS = 60000;
const NO_CODE = -1;

const KNOWN_CODES: Record<number, string> = {
  10104: 'Record not found',
  10105: 'Invalid API key',
  18020: 'Insufficient credit',
  18025: 'No permission to call APIs',
  40000: 'Parameter error',
  50000: 'System error',
  429: 'Rate limit exceeded (JoggAI allows 20 create requests a minute)',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readEnvelope(body: unknown): JoggAiEnvelope {
  if (typeof body === 'string') {
    try {
      return readEnvelope(JSON.parse(body));
    } catch {
      return { code: NO_CODE, msg: plainText(body).slice(0, 300) };
    }
  }
  if (!isRecord(body)) {
    return { code: NO_CODE, msg: 'empty response' };
  }
  const code = typeof body['code'] === 'number' ? body['code'] : NO_CODE;
  const msg = [body['msg'], body['message'], body['error']].find(isFilledText) ?? '';
  return { ...body, code, msg, data: body['data'] };
}

function plainText(text: string): string {
  return text
    .replace(/<(style|script)[^>]*>[^]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isFilledText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function describeCode({ code, msg, retryAfter }: JoggAiEnvelope): string {
  const known = KNOWN_CODES[code];
  const text = known && msg && !msg.toLowerCase().startsWith(known.toLowerCase()) ? `${known} - ${msg}` : msg || known || 'Unknown error';
  return typeof retryAfter === 'number' ? `${text} Retry after ${retryAfter} seconds.` : text;
}

function describeTransportError({ error, timeoutMs }: { error: unknown; timeoutMs: number }): string {
  if (!(error instanceof Error)) {
    return `could not reach the JoggAI API (${String(error)}).`;
  }
  if (error.name === 'AbortError' || error.name === 'TimeoutError') {
    return `JoggAI did not answer within ${timeoutMs / 1000} seconds.`;
  }
  const cause = isRecord(error.cause) ? [error.cause['code'], error.cause['message']].find(isFilledText) : undefined;
  return `could not reach the JoggAI API (${[error.message, cause].filter(isFilledText).join(': ')}).`;
}

function isWrite(method: HttpMethod): boolean {
  return method !== HttpMethod.GET;
}

async function requestEnvelope({
  apiKey,
  method,
  path,
  op,
  body,
  queryParams,
  timeoutMs = isWrite(method) ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS,
}: JoggAiRequest): Promise<JoggAiEnvelope> {
  const retryWarning = isWrite(method)
    ? ' The request may still have been applied on JoggAI; check before retrying.'
    : '';
  const key = apiKey.trim();
  if (!/^[\x21-\x7e]+$/.test(key)) {
    throw new JoggAiError({
      message: 'The JoggAI API key contains a space, a line break or another character a key cannot have. Copy it again from the JoggAI dashboard.',
      code: NO_CODE,
      responseBody: undefined,
    });
  }
  let raw: unknown;
  try {
    const response = await httpClient.sendRequest({
      method,
      url: `${BASE_URL}${path}`,
      headers: {
        'x-api-key': key,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body,
      queryParams,
      timeout: timeoutMs,
    });
    raw = response.body;
  } catch (error) {
    if (error instanceof HttpError) {
      const details = error.errorMessage();
      const envelope = readEnvelope(details.response.body);
      throw new JoggAiError({
        message: `JoggAI ${op} failed (HTTP ${details.response.status}${
          envelope.code === NO_CODE ? '' : `, code ${envelope.code}`
        }): ${describeCode(envelope)}${details.response.status >= 500 ? retryWarning : ''}`,
        code: envelope.code,
        status: details.response.status,
        responseBody: details.response.body,
      });
    }
    throw new JoggAiError({
      message: `JoggAI ${op} failed: ${describeTransportError({ error, timeoutMs })}${retryWarning}`,
      code: NO_CODE,
      responseBody: undefined,
    });
  }
  const envelope = readEnvelope(raw);
  if (envelope.code !== 0) {
    throw new JoggAiError({
      message: `JoggAI ${op} failed (${envelope.code}): ${describeCode(envelope)}`,
      code: envelope.code,
      responseBody: raw,
    });
  }
  return envelope;
}

async function request(params: JoggAiRequest): Promise<Record<string, unknown>> {
  const envelope = await requestEnvelope(params);
  return isRecord(envelope.data) ? envelope.data : {};
}

async function requestId({ key, ...params }: JoggAiRequest & { key: string }): Promise<string | number> {
  const data = await request(params);
  const id = data[key];
  if (typeof id === 'number' || isFilledText(id)) {
    return id;
  }
  throw new JoggAiError({
    message: `JoggAI ${params.op} returned no ${key}. The request may have been applied on JoggAI; check before retrying.`,
    code: 0,
    responseBody: data,
  });
}

async function requestPage({
  key,
  page,
  pageSize,
  filters,
  ...params
}: Omit<JoggAiRequest, 'method' | 'queryParams'> & {
  key: string;
  page: number | undefined;
  pageSize: number | undefined;
  filters: Record<string, string>;
}): Promise<{ items: Record<string, unknown>[]; hasMore: boolean }> {
  const paging = pageParams({ page, pageSize });
  const pageNumber = Number(paging['page']);
  const size = Number(paging['page_size']);
  const load = async (wanted: number) =>
    listOf({
      value: await request({
        ...params,
        method: HttpMethod.GET,
        queryParams: { ...paging, page: String(wanted), ...filters },
      }),
      key,
    });
  const items = await load(pageNumber);
  if (items.length > size) {
    return {
      items: items.slice((pageNumber - 1) * size, pageNumber * size),
      hasMore: items.length > pageNumber * size,
    };
  }
  if (pageNumber > 1 && items.length > 0) {
    const firstPage = await load(1);
    if (JSON.stringify(firstPage) === JSON.stringify(items)) {
      return { items: [], hasMore: false };
    }
  }
  return { items, hasMore: items.length === size };
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function listOf({ value, key }: { value: Record<string, unknown>; key: string }): Record<string, unknown>[] {
  return records(value[key]);
}

function pageParams({ page, pageSize }: { page: number | undefined; pageSize: number | undefined }): Record<string, string> {
  return {
    page: String(Math.max(Math.trunc(page ?? 1), 1)),
    page_size: String(Math.min(Math.max(Math.trunc(pageSize ?? 20), 1), 100)),
  };
}

function compact(values: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) => {
      const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
      return text ? [[key, text]] : [];
    })
  );
}

function requiredText({ value, label }: { value: unknown; label: string }): string {
  const { text } = compact({ text: value });
  if (!text) {
    throw new Error(`${label} is required.`);
  }
  return text;
}

function toWord({ value, words }: { value: unknown; words: string[] }): string | undefined {
  const { text } = compact({ text: value });
  return text === undefined ? undefined : words[Number(text)] ?? text;
}

function toIntegerId({ value, label }: { value: string | number; label: string }): number {
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) {
    throw new Error(`${label} must be a numeric JoggAI ID, e.g. 12345.`);
  }
  const id = Number(text);
  if (!Number.isSafeInteger(id)) {
    throw new Error(`${label} is too long to be a JoggAI ID.`);
  }
  return id;
}

function toAvatarType(value: unknown): number {
  const text = String(value ?? '').trim().toLowerCase();
  if (['', '0', 'public'].includes(text)) {
    return 0;
  }
  if (['1', 'custom'].includes(text)) {
    return 1;
  }
  throw new Error('Avatar Type must be public or custom.');
}

function toYesNo({ value, label }: { value: unknown; label: string }): boolean | undefined {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) {
    return undefined;
  }
  if (['yes', 'true'].includes(text)) {
    return true;
  }
  if (['no', 'false'].includes(text)) {
    return false;
  }
  throw new Error(`${label} must be yes or no.`);
}

async function registerWebhook({
  apiKey,
  url,
  events,
  store,
  storeKey,
}: {
  apiKey: string;
  url: string;
  events: string[];
  store: Store;
  storeKey: string;
}): Promise<void> {
  const leftover = endpointIdOf(await store.get<unknown>(storeKey));
  if (leftover !== undefined) {
    await deleteEndpoint({ apiKey, endpointId: leftover }).catch((error: unknown) => {
      console.warn(`[jogg-ai] could not remove the earlier webhook endpoint ${leftover}`, error);
    });
  }
  const data = await request({
    apiKey,
    method: HttpMethod.POST,
    path: '/v2/endpoint',
    op: 'register webhook',
    body: { url, status: 'enabled', events },
  });
  const endpointId = data['endpoint_id'];
  if (typeof endpointId !== 'string' && typeof endpointId !== 'number') {
    throw new Error(
      'JoggAI register webhook failed: the response did not include an endpoint_id, so the endpoint cannot be removed automatically. Delete it in the JoggAI dashboard before enabling again.'
    );
  }
  const secret = data['secret'];
  try {
    await store.put(storeKey, {
      endpoint_id: String(endpointId),
      ...(typeof secret === 'string' && secret.length > 0 ? { secret } : {}),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await deleteEndpoint({ apiKey, endpointId: String(endpointId) }).catch(() => {
      throw new Error(
        `Could not save the JoggAI webhook (${reason}), and endpoint ${String(endpointId)} could not be removed. Delete it in the JoggAI dashboard before enabling again.`
      );
    });
    throw error;
  }
}

function endpointIdOf(saved: unknown): string | undefined {
  const endpointId = isRecord(saved) ? saved['endpoint_id'] : undefined;
  return isFilledText(endpointId) ? endpointId : undefined;
}

async function deleteEndpoint({ apiKey, endpointId }: { apiKey: string; endpointId: string }): Promise<void> {
  try {
    await request({
      apiKey,
      method: HttpMethod.DELETE,
      path: `/v2/endpoint/${encodeURIComponent(endpointId)}`,
      op: 'delete webhook',
    });
  } catch (error) {
    const isGone =
      error instanceof JoggAiError && (error.code === 10104 || error.status === 404 || error.status === 410);
    if (!isGone) {
      throw error;
    }
  }
}

async function unregisterWebhook({
  apiKey,
  store,
  storeKey,
}: {
  apiKey: string;
  store: Store;
  storeKey: string;
}): Promise<void> {
  const endpointId = endpointIdOf(await store.get<unknown>(storeKey));
  if (endpointId !== undefined) {
    await deleteEndpoint({ apiKey, endpointId });
  }
  await store.delete(storeKey);
}

async function acceptEvent({
  payload,
  events,
  store,
  storeKey,
  dedupeKey,
}: {
  payload: { body: unknown; headers?: Record<string, string>; rawBody?: unknown };
  events: string[];
  store: Store;
  storeKey: string;
  dedupeKey: string;
}): Promise<Record<string, unknown>[]> {
  const body = payload.body;
  if (!isRecord(body) || typeof body['event'] !== 'string' || !events.includes(body['event'])) {
    return [];
  }
  const data = body['data'];
  const videoId = isRecord(data)
    ? [data['video_id'], data['project_id']].find((id) => typeof id === 'number' || isFilledText(id))
    : undefined;
  if (videoId === undefined) {
    return [];
  }
  const saved = await store.get<unknown>(storeKey);
  const secret = isRecord(saved) && typeof saved['secret'] === 'string' ? saved['secret'] : undefined;
  if (secret !== undefined) {
    const signature = headerValue({ headers: payload.headers, name: 'x-webhook-signature' });
    if (!signature || !isValidSignature({ secret, signature, rawBody: payload.rawBody })) {
      console.warn('[jogg-ai] ignored a webhook delivery with a missing or wrong X-Webhook-Signature');
      return [];
    }
  }
  const outcome = body['event'].endsWith('_failed') ? 'failed' : 'success';
  const videoKey = `${String(videoId)}:${outcome}`;
  const eventId = body['event_id'];
  const keys = isFilledText(eventId) ? [`event:${eventId}`, `video:${videoKey}`] : [`video:${videoKey}`];
  const seen = await store.get<unknown>(dedupeKey);
  const seenKeys = Array.isArray(seen) ? seen.filter((key): key is string => typeof key === 'string') : [];
  if (keys.some((key) => seenKeys.includes(key))) {
    return [];
  }
  await store.put(dedupeKey, [...seenKeys, ...keys].slice(-MAX_SEEN_KEYS));
  return [{ ...body, [DEDUPE_KEY_PROPERTY]: videoKey }];
}

function headerValue({ headers, name }: { headers: Record<string, string> | undefined; name: string }): string | undefined {
  const match = Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === name);
  return match ? match[1] : undefined;
}

function isValidSignature({ secret, signature, rawBody }: { secret: string; signature: string; rawBody: unknown }): boolean {
  const raw = Buffer.isBuffer(rawBody) ? rawBody : typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : undefined;
  if (!raw) {
    return false;
  }
  const expected = Buffer.from(createHmac('sha256', secret).update(raw).digest('hex'), 'utf8');
  const received = Buffer.from(signature.trim().toLowerCase(), 'utf8');
  return expected.length === received.length && timingSafeEqual(expected, received);
}

class JoggAiError extends Error {
  readonly code: number;
  readonly status: number | undefined;
  readonly responseBody: unknown;
  constructor({
    message,
    code,
    status,
    responseBody,
  }: {
    message: string;
    code: number;
    status?: number;
    responseBody: unknown;
  }) {
    super(message);
    this.name = 'JoggAiError';
    this.code = code;
    this.status = status;
    this.responseBody = responseBody;
  }
}

type JoggAiRequest = {
  apiKey: string;
  method: HttpMethod;
  path: string;
  op: string;
  body?: Record<string, unknown>;
  queryParams?: QueryParams;
  timeoutMs?: number;
};

type JoggAiEnvelope = {
  code: number;
  msg: string;
  data?: unknown;
  [key: string]: unknown;
};

export const joggAiClient = {
  request,
  requestId,
  requestPage,
  requestEnvelope,
  toIntegerId,
  toAvatarType,
  toYesNo,
  toWord,
  requiredText,
  aspectRatios: ['portrait', 'landscape', 'square'],
  listOf,
  records,
  pageParams,
  compact,
  isRecord,
};

export const joggAiWebhooks = {
  registerWebhook,
  unregisterWebhook,
  acceptEvent,
};

export { JoggAiError };
export type { JoggAiEnvelope, JoggAiRequest };
