import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { DEDUPE_KEY_PROPERTY } from '@activepieces/pieces-framework';
import { bigCommerceAuth, MAX_PAGE_SIZE, normalizeStoreHash } from './constants';
import { BigCommerceError, bigCommerceApiService, BigCommerceRecord } from './requests';

const MAX_ADDRESS_SCAN_PAGES = 20;

function parseCommaList({ value, field }: { value: string | undefined | null; field: string }): string[] {
  if (value === undefined || value === null) return [];
  const parts = readJsonList({ value, field }) ?? value.split(',');
  return parts.map((part) => part.trim()).filter((part) => part !== '');
}

function readJsonList({ value, field }: { value: string; field: string }): string[] | undefined {
  if (!/^\s*\[[\s\S]*\]\s*$/.test(value)) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item) => item !== null).map((item) => plainItemText({ item, field })) : undefined;
  } catch (err) {
    if (err instanceof SyntaxError) return undefined;
    throw err;
  }
}

function plainItemText({ item, field }: { item: unknown; field: string }): string {
  if (typeof item !== 'string' && typeof item !== 'number') {
    throw new Error(`${field} must hold only texts or numbers. Map the names or IDs instead of whole objects.`);
  }
  return String(item);
}

function parsePositiveIntId({ value, field }: { value: unknown; field: string }): number {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d+$/.test(text) || Number(text) <= 0 || !Number.isSafeInteger(Number(text))) {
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
  const parts = parseCommaList({ value, field });
  if (parts.length === 0 && typeof value === 'string' && value.trim() !== '') {
    throw new Error(`${field} holds no ID, got "${value}".`);
  }
  return parts.map((part) => parsePositiveIntId({ value: part, field }));
}

function parseOptionalIdList({ value, field }: { value: string | undefined | null; field: string }): number[] | undefined {
  const isEmptyList = typeof value === 'string' && readJsonList({ value, field })?.length === 0;
  const ids = isEmptyList ? [] : parseIdList({ value, field });
  return ids.length > 0 ? ids : undefined;
}

function requiredText({ value, field }: { value: string | undefined | null; field: string }): string {
  const text = value?.trim() ?? '';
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
  if (date === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  return `${date}${endOfDay ? 'T23:59:59Z' : 'T00:00:00Z'}`;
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
  const stored = await findDuplicateAddress({ auth, customerId, address });
  return { ...created, data: [stored], already_existed: true };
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
  return typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

function phoneDigits(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\D/g, '') : '';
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

async function findDuplicateAddress({
  auth,
  customerId,
  address,
}: {
  auth: bigCommerceAuth;
  customerId: number;
  address: AddressInput;
}): Promise<BigCommerceRecord> {
  const phone = phoneDigits(address.phone);
  const differences = (stored: BigCommerceRecord) =>
    (phone !== '' || sameText({ stored: stored['phone'], input: address.phone }) ? 0 : 8) +
    (normalText(stored['company']) === '' ? 0 : 4) +
    (sameText({ stored: stored['state_or_province'], input: address.state_or_province }) ? 0 : 2) +
    (normalText(stored['address_type']) === 'commercial' ? 1 : 0);
  const { matches, complete } = await scanAddresses({
    auth,
    customerId,
    isMatch: (stored) => isSameAddress({ stored, input: address }) && phoneDigits(stored['phone']) === phone,
    isEnough: (stored) => differences(stored) === 0,
  });
  const [closest] = [...matches].sort((left, right) => differences(left) - differences(right));
  if (closest !== undefined && (complete || differences(closest) === 0)) return closest;
  throw new Error(
    complete
      ? `BigCommerce reports that customer ${customerId} already has this address, but it was not found in the customer's address list. No address was created.`
      : `BigCommerce reports that customer ${customerId} already has this address, but it is not among the first ${MAX_ADDRESS_SCAN_PAGES * MAX_PAGE_SIZE} addresses. No address was created.`
  );
}

async function scanAddresses({
  auth,
  customerId,
  isMatch,
  isEnough,
}: {
  auth: bigCommerceAuth;
  customerId: number;
  isMatch: (stored: BigCommerceRecord) => boolean;
  isEnough: (stored: BigCommerceRecord) => boolean;
}): Promise<{ matches: BigCommerceRecord[]; complete: boolean }> {
  const matches: BigCommerceRecord[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const response = await bigCommerceApiService.fetchCustomerAddresses({
      auth,
      query: { 'customer_id:in': customerId, limit: MAX_PAGE_SIZE, page },
    });
    matches.push(...response.data.filter(isMatch));
    if (matches.some(isEnough)) break;
    totalPages = response.meta?.pagination?.total_pages ?? 1;
    page += 1;
  } while (page <= totalPages && page <= MAX_ADDRESS_SCAN_PAGES);
  return { matches, complete: totalPages <= MAX_ADDRESS_SCAN_PAGES };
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
  const {
    matches: [existing],
    complete,
  } = await scanAddresses({
    auth,
    customerId,
    isMatch: (stored) => isSameAddress({ stored, input: address }),
    isEnough: () => true,
  });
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
  return { found: true, data: created.data[0] };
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
  isRepublish,
}: {
  auth: bigCommerceAuth;
  scope: string;
  webhookUrl: string;
  store: WebhookStore;
  cacheKey: string;
  isRepublish?: boolean;
}): Promise<void> {
  const leftoverId = await store.get(cacheKey);
  if (isWebhookId(leftoverId)) {
    const isKept =
      isRepublish === true &&
      (await activateWebhook({ auth, webhookId: leftoverId, webhookUrl, store, cacheKey }));
    if (isKept) return;
    await bigCommerceApiService.deleteWebhook({ auth, webhookId: leftoverId });
  }
  const storedSecret = await store.get(secretKeyOf(cacheKey));
  const secret = typeof storedSecret === 'string' && storedSecret !== '' ? storedSecret : randomBytes(24).toString('hex');
  await store.put(secretKeyOf(cacheKey), secret);
  const webhookId = await registerWebhook({ auth, scope, webhookUrl, headers: { [SECRET_HEADER]: secret } });
  try {
    await store.put(cacheKey, webhookId);
  } catch (err) {
    const isDeleted = await bigCommerceApiService.deleteWebhook({ auth, webhookId }).then(
      () => true,
      () => false
    );
    if (isDeleted) throw err;
    throw new Error(
      `${err instanceof Error ? err.message : String(err)} BigCommerce webhook ${webhookId} was created and could not be deleted again.`
    );
  }
}

async function registerWebhook({
  auth,
  scope,
  webhookUrl,
  headers,
}: {
  auth: bigCommerceAuth;
  scope: string;
  webhookUrl: string;
  headers: Record<string, string>;
}): Promise<string | number> {
  try {
    const webhook = await bigCommerceApiService.createWebhook({
      auth,
      payload: { scope, destination: webhookUrl, is_active: true, headers },
    });
    return webhook.id;
  } catch (err) {
    const webhookId = await bigCommerceApiService
      .findWebhook({ auth, scope, destination: webhookUrl })
      .catch(() => undefined);
    const isTakenOver =
      webhookId !== undefined &&
      (await bigCommerceApiService
        .updateWebhook({ auth, webhookId, payload: { is_active: true, destination: webhookUrl, headers } })
        .catch(() => false));
    if (webhookId === undefined || !isTakenOver) throw err;
    return webhookId;
  }
}

async function activateWebhook({
  auth,
  webhookId,
  webhookUrl,
  store,
  cacheKey,
}: {
  auth: bigCommerceAuth;
  webhookId: string | number;
  webhookUrl: string;
  store: WebhookStore;
  cacheKey: string;
}): Promise<boolean> {
  const secret = await store.get(secretKeyOf(cacheKey));
  const headers = typeof secret === 'string' && secret !== '' ? { [SECRET_HEADER]: secret } : undefined;
  return await bigCommerceApiService.updateWebhook({
    auth,
    webhookId,
    payload: { is_active: true, destination: webhookUrl, ...(headers ? { headers } : {}) },
  });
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
  if (!isWebhookId(webhookId)) return;
  const isActive = await activateWebhook({ auth, webhookId, webhookUrl, store, cacheKey });
  if (!isActive) {
    await enableWebhook({ auth, scope, webhookUrl, store, cacheKey });
  }
}

async function disableWebhook({
  auth,
  store,
  cacheKey,
  isRepublish,
}: {
  auth: bigCommerceAuth;
  store: WebhookStore;
  cacheKey: string;
  isRepublish?: boolean;
}): Promise<void> {
  if (isRepublish === true) return;
  const webhookId = await store.get(cacheKey);
  if (!isWebhookId(webhookId)) return;
  await bigCommerceApiService.deleteWebhook({ auth, webhookId });
  await store.delete(cacheKey);
}

function hasValidSecret({ secret, headers }: { secret: unknown; headers: Record<string, string> | undefined }): boolean {
  if (typeof secret !== 'string' || secret === '') return true;
  const given = Object.entries(headers ?? {}).find(([name]) => name.toLowerCase() === SECRET_HEADER)?.[1];
  if (typeof given !== 'string') return false;
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(given), digest(secret));
}

function isFromAnotherStore({ body, storeHash }: { body: unknown; storeHash: string }): boolean {
  if (typeof body !== 'object' || body === null || !('producer' in body) || typeof body.producer !== 'string') return false;
  const producerHash = /^stores\/([a-z0-9]+)$/i.exec(body.producer)?.[1];
  return producerHash !== undefined && producerHash.toLowerCase() !== normalizeStoreHash(storeHash).toLowerCase();
}

async function receiveWebhookEvent({
  auth,
  store,
  cacheKey,
  storeKey,
  payload,
}: {
  auth: bigCommerceAuth;
  store: WebhookStore;
  cacheKey: string;
  storeKey: string;
  payload: { body: unknown; headers?: Record<string, string> };
}): Promise<unknown[]> {
  if (!hasValidSecret({ secret: await store.get(secretKeyOf(cacheKey)), headers: payload.headers })) {
    console.warn('[bigcommerce] ignored a webhook delivery without the secret header of this flow');
    return [];
  }
  if (isFromAnotherStore({ body: payload.body, storeHash: auth.storeHash })) {
    console.warn('[bigcommerce] ignored a webhook delivery of a store this flow is not connected to');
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
  settleMs = DEDUPE_SETTLE_MS,
}: {
  store: WebhookStore;
  storeKey: string;
  body: unknown;
  now?: number;
  settleMs?: number;
}): Promise<unknown[]> {
  const eventKey = eventKeyOf(body);
  if (eventKey === undefined || typeof body !== 'object' || body === null) return [body];
  const slotKey = seenSlotKey({ storeKey, eventKey });
  const isRepeat = await rememberEvent({ store, slotKey, eventKey, now, settleMs }).catch((err: unknown) => {
    console.warn('[bigcommerce] could not check a webhook delivery for repeats', err instanceof Error ? err.message : err);
    return false;
  });
  return isRepeat ? [] : [{ ...body, [DEDUPE_KEY_PROPERTY]: `bigcommerce:${eventKey}` }];
}

async function rememberEvent({
  store,
  slotKey,
  eventKey,
  now,
  settleMs,
}: {
  store: WebhookStore;
  slotKey: string;
  eventKey: string;
  now: number;
  settleMs: number;
}): Promise<boolean> {
  const readFresh = async () =>
    readSeenEntries(await store.get(slotKey)).filter((entry) => now - entry.seenAt < DEDUPE_WINDOW_MS);
  let entries = await readFresh();
  if (entries.some((entry) => entry.key === eventKey)) return true;
  for (let attempt = 0; attempt < DEDUPE_WRITE_ATTEMPTS && !entries.some((entry) => entry.key === eventKey); attempt++) {
    await store.put(slotKey, [...entries, { key: eventKey, seenAt: now }].slice(-DEDUPE_MAX_PER_SLOT));
    await new Promise((resolve) => setTimeout(resolve, settleMs));
    entries = await readFresh();
  }
  return false;
}

const SECRET_HEADER = 'x-activepieces-secret';
const WEBHOOK_RENEW_CRON = '17 3 * * *';
const DEDUPE_WINDOW_MS = 49 * 60 * 60 * 1000;
const DEDUPE_SLOTS = 1024;
const DEDUPE_WRITE_ATTEMPTS = 3;
const DEDUPE_SETTLE_MS = 100;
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
  parseOptionalIdList,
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
