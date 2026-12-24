import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { DEDUPE_KEY_PROPERTY } from '@activepieces/pieces-framework';
import { bigCommerceAuth, MAX_PAGE_SIZE } from './constants';
import { BigCommerceError, bigCommerceApiService, BigCommerceRecord } from './requests';

const MAX_ADDRESS_SCAN_PAGES = 20;

function parseCommaList(value: string | undefined | null): string[] {
  if (value === undefined || value === null) return [];
  const parts = readJsonList(value) ?? value.split(',');
  return parts.map((part) => part.trim()).filter((part) => part !== '');
}

function readJsonList(value: string): string[] | undefined {
  if (!/^\s*\[[\s\S]*\]\s*$/.test(value)) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    const isPlainList = Array.isArray(parsed) && parsed.every((item) => ['string', 'number'].includes(typeof item));
    return isPlainList ? parsed.map(String) : undefined;
  } catch {
    return undefined;
  }
}

function parsePositiveIntId({ value, field }: { value: unknown; field: string }): number {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d+$/.test(text) || Number(text) <= 0) {
    throw new Error(`${field} must be a positive whole number, got "${String(value)}".`);
  }
  return Number(text);
}

function parseNonNegativeIntId({ value, field }: { value: unknown; field: string }): number {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d+$/.test(text)) {
    throw new Error(`${field} must be a whole number of 0 or more, got "${String(value)}".`);
  }
  return Number(text);
}

function parseIdList({ value, field }: { value: string | undefined | null; field: string }): number[] {
  const parts = parseCommaList(value);
  if (parts.length === 0 && typeof value === 'string' && value.trim() !== '') {
    throw new Error(`${field} holds no ID, got "${value}".`);
  }
  return parts.map((part) => parsePositiveIntId({ value: part, field }));
}

function requiredText({ value, field }: { value: string; field: string }): string {
  const text = value.trim();
  if (text === '') {
    throw new Error(`${field} is empty. Fill it in, or check the value mapped into it.`);
  }
  return text;
}

function parseTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tags = value
    .filter((tag) => tag !== null && tag !== undefined)
    .map((tag) => {
      if (typeof tag === 'object') {
        throw new Error('Tags must be a list of texts, got a list of objects. Map the tag names instead.');
      }
      return String(tag).trim();
    })
    .filter((tag) => tag !== '');
  return tags.length > 0 ? tags : undefined;
}

function parseYesNo({ value, field }: { value: string | undefined | null; field: string }): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (value === 'yes') return true;
  if (value === 'no') return false;
  throw new Error(`${field} must be "yes" or "no", got "${value}".`);
}

function parseIsoDate({ value, field }: { value: string | undefined | null; field: string }): string | undefined {
  if (value === undefined || value === null || value.trim() === '') return undefined;
  const text = value.trim();
  const parts = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(text);
  const isDate = parts !== null && (parts[4] !== undefined || parts[5] === undefined);
  if (!isDate || Number.isNaN(Date.parse(text)) || !isCalendarDay({ year: parts[1], month: parts[2], day: parts[3] })) {
    throw new Error(`${field} must be an ISO 8601 date, for example 2026-01-31 or 2026-01-31T15:00:00Z. Got "${value}".`);
  }
  return parts[4] !== undefined && parts[5] === undefined ? `${text}Z` : text;
}

function isCalendarDay({ year, month, day }: { year: string; month: string; day: string }): boolean {
  const lastDay = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  return Number(day) >= 1 && Number(day) <= lastDay;
}

function parseOrderDate({
  value,
  field,
  endOfDay,
}: {
  value: string | undefined | null;
  field: string;
  endOfDay: boolean;
}): string | undefined {
  const text = value?.trim() ?? '';
  const rfc = /^(?:[A-Z][a-z]{2}, *)?(\d{1,2}) ([A-Z][a-z]{2}) (\d{4}) \d{2}:\d{2}(?::\d{2})? (?:[+-]\d{4}|GMT|UT|UTC)$/.exec(text);
  if (rfc) {
    const month = String(MONTH_NAMES.indexOf(rfc[2]) + 1);
    if (Number.isNaN(Date.parse(text)) || month === '0' || !isCalendarDay({ year: rfc[3], month, day: rfc[1] })) {
      throw new Error(`${field} is not a valid date: "${value}".`);
    }
    return new Date(text).toISOString();
  }
  const date = parseIsoDate({ value, field });
  return date !== undefined && endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T23:59:59Z` : date;
}

function validatePaging({
  limit,
  page,
}: {
  limit: number | undefined | null;
  page: number | undefined | null;
}): { limit?: number; page?: number } {
  const result: { limit?: number; page?: number } = {};
  if (limit !== undefined && limit !== null) {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) {
      throw new Error(`Limit must be a whole number from 1 to ${MAX_PAGE_SIZE}, got ${limit}.`);
    }
    result.limit = limit;
  }
  if (page !== undefined && page !== null) {
    if (!Number.isInteger(page) || page < 1) {
      throw new Error(`Page must be a whole number of 1 or more, got ${page}.`);
    }
    result.page = page;
  }
  return result;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toRfc2822({ value, field }: { value: string | undefined | null; field: string }): string | undefined {
  if (value === undefined || value === null || value.trim() === '') return undefined;
  const text = value.trim();
  const looksIso = /^\d{4}-\d{2}-\d{2}/.test(text);
  const date = new Date((looksIso ? parseIsoDate({ value: text, field }) : undefined) ?? text);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`${field} is not a valid date: "${value}". Use ISO 8601, for example 2026-11-20T10:00:00Z.`);
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${DAY_NAMES[date.getUTCDay()]}, ${pad(date.getUTCDate())} ${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} +0000`;
}

async function runCreateBlogPost({
  auth,
  input,
}: {
  auth: bigCommerceAuth;
  input: BlogPostInput;
}) {
  return await bigCommerceApiService.createBlogPost({
    auth,
    payload: {
      title: input.title,
      body: input.body,
      author: input.author,
      tags: input.tags,
      is_published: input.is_published,
      meta_description: input.meta_description,
      meta_keywords: input.meta_keywords,
      published_date: toRfc2822({ value: input.published_date, field: 'Published Date' }),
      url: input.url,
    },
  });
}

function toAddressPayload({ customerId, address }: { customerId: number; address: AddressInput }) {
  return {
    customer_id: customerId,
    first_name: address.first_name,
    last_name: address.last_name,
    address1: address.address1,
    address2: address.address2,
    city: address.city,
    state_or_province: address.state_or_province,
    postal_code: address.postal_code,
    country_code: address.country_code,
    phone: address.phone,
  };
}

async function runCreateCustomerAddress({
  auth,
  customerId,
  address,
}: {
  auth: bigCommerceAuth;
  customerId: number;
  address: AddressInput;
}): Promise<CreatedAddress> {
  const created = await bigCommerceApiService.createCustomerAddress({
    auth,
    payload: [toAddressPayload({ customerId, address })],
  });
  if (created.data.length > 0) {
    return { ...created, already_existed: false };
  }
  const { existing } = await findAddress({ auth, customerId, address });
  return { ...created, data: existing ? [existing] : [], already_existed: true };
}

async function runSearchCustomerAddresses({
  auth,
  customerIds,
  name,
  limit,
  page,
}: {
  auth: bigCommerceAuth;
  customerIds: number[];
  name: string | undefined | null;
  limit: number | undefined | null;
  page: number | undefined | null;
}) {
  const paging = validatePaging({ limit, page });
  return await bigCommerceApiService.fetchCustomerAddresses({
    auth,
    query: {
      'customer_id:in': customerIds.length > 0 ? customerIds.join(',') : undefined,
      'name:in': name,
      ...paging,
    },
  });
}

function sameText({ stored, input }: { stored: unknown; input: string | undefined | null }): boolean {
  return normalText(stored) === normalText(input);
}

function normalText(value: unknown): string {
  return typeof value === 'string' ? value.normalize('NFC').trim().toLowerCase() : '';
}

function isSameAddress({ stored, input }: { stored: BigCommerceRecord; input: AddressInput }): boolean {
  return (
    sameText({ stored: stored['first_name'], input: input.first_name }) &&
    sameText({ stored: stored['last_name'], input: input.last_name }) &&
    sameText({ stored: stored['address1'], input: input.address1 }) &&
    sameText({ stored: stored['address2'], input: input.address2 }) &&
    sameText({ stored: stored['city'], input: input.city }) &&
    sameText({ stored: stored['postal_code'], input: input.postal_code }) &&
    sameText({ stored: stored['country_code'], input: input.country_code })
  );
}

async function findAddress({
  auth,
  customerId,
  address,
}: {
  auth: bigCommerceAuth;
  customerId: number;
  address: AddressInput;
}): Promise<{ existing: BigCommerceRecord | undefined; complete: boolean }> {
  let page = 1;
  let totalPages = 1;
  do {
    const response = await bigCommerceApiService.fetchCustomerAddresses({
      auth,
      query: { 'customer_id:in': customerId, limit: MAX_PAGE_SIZE, page },
    });
    const existing = response.data.find((stored) => isSameAddress({ stored, input: address }));
    if (existing) {
      return { existing, complete: true };
    }
    totalPages = response.meta?.pagination?.total_pages ?? 1;
    page += 1;
  } while (page <= totalPages && page <= MAX_ADDRESS_SCAN_PAGES);
  return { existing: undefined, complete: totalPages <= MAX_ADDRESS_SCAN_PAGES };
}

async function runFindOrCreateCustomerAddress({
  auth,
  customerId,
  address,
}: {
  auth: bigCommerceAuth;
  customerId: number;
  address: AddressInput;
}): Promise<{ found: boolean; data: BigCommerceRecord | BigCommerceRecord[] }> {
  const { existing, complete } = await findAddress({ auth, customerId, address });
  if (existing) {
    return { found: true, data: existing };
  }
  if (!complete) {
    throw new Error(
      `Customer ${customerId} has more than ${MAX_ADDRESS_SCAN_PAGES * MAX_PAGE_SIZE} addresses, so the existing-address check could not finish. No address was created.`
    );
  }
  const created = await runCreateCustomerAddress({ auth, customerId, address });
  if (!created.already_existed) {
    return { found: false, data: created.data };
  }
  const [stored] = created.data;
  if (stored === undefined) {
    throw new Error(
      `BigCommerce reports that customer ${customerId} already has this address, but it was not in the customer's address list. No address was created.`
    );
  }
  return { found: true, data: stored };
}

async function createOrFind({
  create,
  find,
}: {
  create: () => Promise<{ found: false; data: unknown; partial_failure?: string }>;
  find: () => Promise<BigCommerceRecord[]>;
}): Promise<{ found: boolean; data: unknown; partial_failure?: string }> {
  try {
    return await create();
  } catch (err) {
    if (!(err instanceof BigCommerceError) || (err.status !== 409 && err.status !== 422)) throw err;
    const matches = await find().catch(() => []);
    if (matches.length === 0) throw err;
    return { found: true, data: matches };
  }
}

function secretKeyOf(cacheKey: string): string {
  return `${cacheKey}-secret`;
}

function isWebhookId(value: unknown): value is string | number {
  return typeof value === 'number' || (typeof value === 'string' && value !== '');
}

async function enableWebhook({
  auth,
  scope,
  webhookUrl,
  store,
  cacheKey,
}: {
  auth: bigCommerceAuth;
  scope: string;
  webhookUrl: string;
  store: WebhookStore;
  cacheKey: string;
}): Promise<void> {
  const leftoverId = await store.get(cacheKey);
  if (isWebhookId(leftoverId)) {
    await bigCommerceApiService.deleteWebhook({ auth, webhookId: leftoverId });
    await store.delete(cacheKey);
  }
  const secret = randomBytes(24).toString('hex');
  await store.put(secretKeyOf(cacheKey), secret);
  const webhook = await bigCommerceApiService.createWebhook({
    auth,
    payload: { scope, destination: webhookUrl, is_active: true, headers: { [SECRET_HEADER]: secret } },
  });
  try {
    await store.put(cacheKey, webhook.id);
  } catch (err) {
    const isDeleted = await bigCommerceApiService.deleteWebhook({ auth, webhookId: webhook.id }).then(
      () => true,
      () => false
    );
    if (isDeleted) throw err;
    throw new Error(
      `${err instanceof Error ? err.message : String(err)} BigCommerce webhook ${webhook.id} was created and could not be deleted again.`
    );
  }
}

async function renewWebhook({
  auth,
  scope,
  webhookUrl,
  store,
  cacheKey,
}: {
  auth: bigCommerceAuth;
  scope: string;
  webhookUrl: string;
  store: WebhookStore;
  cacheKey: string;
}): Promise<void> {
  const webhookId = await store.get(cacheKey);
  const isActive =
    isWebhookId(webhookId) &&
    (await bigCommerceApiService.updateWebhook({ auth, webhookId, payload: { is_active: true } }));
  if (!isActive) {
    await enableWebhook({ auth, scope, webhookUrl, store, cacheKey });
  }
}

async function disableWebhook({
  auth,
  store,
  cacheKey,
}: {
  auth: bigCommerceAuth;
  store: WebhookStore;
  cacheKey: string;
}): Promise<void> {
  const webhookId = await store.get(cacheKey);
  if (!isWebhookId(webhookId)) return;
  await bigCommerceApiService.deleteWebhook({ auth, webhookId });
  await store.delete(cacheKey);
  await store.delete(secretKeyOf(cacheKey));
}

function hasValidSecret({ secret, headers }: { secret: unknown; headers: Record<string, string> | undefined }): boolean {
  if (typeof secret !== 'string' || secret === '') return true;
  const given = Object.entries(headers ?? {}).find(([name]) => name.toLowerCase() === SECRET_HEADER)?.[1];
  if (typeof given !== 'string') return false;
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(given), digest(secret));
}

async function receiveWebhookEvent({
  store,
  cacheKey,
  storeKey,
  payload,
}: {
  store: WebhookStore;
  cacheKey: string;
  storeKey: string;
  payload: { body: unknown; headers?: Record<string, string> };
}): Promise<unknown[]> {
  if (!hasValidSecret({ secret: await store.get(secretKeyOf(cacheKey)), headers: payload.headers })) {
    console.warn('[bigcommerce] ignored a webhook delivery without the secret header of this flow');
    return [];
  }
  return await dedupeWebhookEvent({ store, storeKey, body: payload.body });
}

function readSeenEntries(value: unknown): SeenEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: SeenEntry[] = [];
  for (const item of value) {
    if (typeof item === 'object' && item !== null && 'key' in item && 'seenAt' in item) {
      const { key, seenAt } = item;
      if (typeof key === 'string' && typeof seenAt === 'number') entries.push({ key, seenAt });
    }
  }
  return entries;
}

function eventKeyOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('hash' in body)) return undefined;
  if (typeof body.hash !== 'string' || body.hash === '') return undefined;
  const scope = 'scope' in body ? body.scope : null;
  const data = 'data' in body ? body.data : null;
  const createdAt = 'created_at' in body ? body.created_at : null;
  return createHash('sha256').update(JSON.stringify([body.hash, scope, data, createdAt])).digest('hex');
}

function seenSlotKey({ storeKey, eventKey }: { storeKey: string; eventKey: string }): string {
  return `${storeKey}-${parseInt(eventKey.slice(0, 8), 16) % DEDUPE_SLOTS}`;
}

async function dedupeWebhookEvent({
  store,
  storeKey,
  body,
  now = Date.now(),
}: {
  store: WebhookStore;
  storeKey: string;
  body: unknown;
  now?: number;
}): Promise<unknown[]> {
  const eventKey = eventKeyOf(body);
  if (eventKey === undefined || typeof body !== 'object' || body === null) return [body];
  const slotKey = seenSlotKey({ storeKey, eventKey });
  const fresh = readSeenEntries(await store.get(slotKey)).filter((entry) => now - entry.seenAt < DEDUPE_WINDOW_MS);
  if (fresh.some((entry) => entry.key === eventKey)) return [];
  await store.put(slotKey, [...fresh, { key: eventKey, seenAt: now }].slice(-DEDUPE_MAX_PER_SLOT));
  return [{ ...body, [DEDUPE_KEY_PROPERTY]: `bigcommerce:${eventKey}` }];
}

const SECRET_HEADER = 'x-activepieces-secret';
const WEBHOOK_RENEW_CRON = '17 3 * * *';
const DEDUPE_WINDOW_MS = 49 * 60 * 60 * 1000;
const DEDUPE_SLOTS = 128;
const DEDUPE_MAX_PER_SLOT = 200;

export {
  dedupeWebhookEvent,
  receiveWebhookEvent,
  DEDUPE_MAX_PER_SLOT,
  DEDUPE_WINDOW_MS,
  parseCommaList,
  parsePositiveIntId,
  parseNonNegativeIntId,
  parseIdList,
  parseYesNo,
  parseIsoDate,
  parseOrderDate,
  parseTags,
  requiredText,
  createOrFind,
  validatePaging,
  toRfc2822,
  runCreateBlogPost,
  runCreateCustomerAddress,
  runSearchCustomerAddresses,
  runFindOrCreateCustomerAddress,
  WEBHOOK_RENEW_CRON,
  enableWebhook,
  renewWebhook,
  disableWebhook,
};

export type BlogPostInput = {
  title: string;
  body: string;
  author?: string;
  url?: string;
  published_date?: string;
  meta_description?: string;
  meta_keywords?: string;
  tags?: string[];
  is_published?: boolean;
};

export type AddressInput = {
  first_name: string;
  last_name: string;
  address1: string;
  address2?: string;
  city: string;
  state_or_province: string;
  postal_code: string;
  country_code: string;
  phone?: string;
};

export type WebhookStore = {
  put(key: string, value: unknown): Promise<unknown>;
  get(key: string): Promise<unknown>;
  delete(key: string): Promise<void>;
};

export type CreatedAddress = {
  data: BigCommerceRecord[];
  already_existed: boolean;
};

export type SeenEntry = {
  key: string;
  seenAt: number;
};
