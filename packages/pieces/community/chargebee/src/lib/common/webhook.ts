import { randomBytes, timingSafeEqual } from 'crypto';
import { HttpMethod } from '@activepieces/pieces-common';
import { DEDUPE_KEY_PROPERTY, Store } from '@activepieces/pieces-framework';

import {
  ChargebeeApiError,
  type ChargebeeListResult,
  chargebeeRequest,
  isRecord,
  parseListResponse,
  pickRecord,
} from './client';

async function enableWebhook({
  context,
  eventType,
}: {
  context: ChargebeeHookContext;
  eventType: string;
}): Promise<void> {
  const site = context.auth.props.site;
  const apiKey = context.auth.props.api_key;
  const previous = await context.store.get<unknown>(WEBHOOK_STORE_KEY);
  const sameUrlIds = await listEndpointIdsForUrl({
    site,
    apiKey,
    webhookUrl: context.webhookUrl,
  });
  const legacyKey = `_chargebee_${eventType}_webhook_id`;
  const legacyId = await context.store.get<unknown>(legacyKey);
  const staleIds = [
    ...new Set([
      ...sameUrlIds,
      ...(isRegistration(previous) ? [previous.endpointId] : []),
      ...(typeof legacyId === 'string' && legacyId.length > 0 ? [legacyId] : []),
    ]),
  ];
  for (const webhookId of staleIds) {
    const deleted = await deleteEndpointOrWarn({ site, apiKey, webhookId });
    if (deleted && webhookId === legacyId) {
      await context.store.delete(legacyKey);
    }
  }
  await context.store.delete(WEBHOOK_STORE_KEY);
  await context.store.delete(LEGACY_PENDING_DELETE_STORE_KEY);
  const registration = await subscribeChargebeeWebhook({
    site,
    apiKey,
    webhookUrl: context.webhookUrl,
    eventType,
  });
  try {
    await context.store.put<ChargebeeWebhookRegistration>(
      WEBHOOK_STORE_KEY,
      registration
    );
  } catch (error) {
    await unsubscribeChargebeeWebhook({
      site,
      apiKey,
      webhookId: registration.endpointId,
    }).catch(() => undefined);
    throw error;
  }
}

async function disableWebhook({
  context,
  eventType,
}: {
  context: ChargebeeHookContext;
  eventType: string;
}): Promise<void> {
  const site = context.auth.props.site;
  const apiKey = context.auth.props.api_key;
  const registration = await context.store.get<unknown>(WEBHOOK_STORE_KEY);
  const deleted = isRegistration(registration)
    ? await deleteEndpointOrWarn({ site, apiKey, webhookId: registration.endpointId })
    : true;
  const legacyKey = `_chargebee_${eventType}_webhook_id`;
  const legacyId = await context.store.get<unknown>(legacyKey);
  const legacyDeleted =
    typeof legacyId === 'string' && legacyId.length > 0
      ? await deleteEndpointOrWarn({ site, apiKey, webhookId: legacyId })
      : true;
  if (deleted) {
    await context.store.delete(WEBHOOK_STORE_KEY);
  }
  if (legacyDeleted) {
    await context.store.delete(legacyKey);
  }
  await context.store.delete(LEGACY_PENDING_DELETE_STORE_KEY);
  const seenOnDisable = await context.store.get<unknown>(SEEN_EVENTS_STORE_KEY);
  if (Array.isArray(seenOnDisable)) {
    for (const id of seenOnDisable) {
      if (typeof id === 'string') {
        await context.store.delete(`${SEEN_EVENT_KEY_PREFIX}${id}`);
      }
    }
  }
  await context.store.delete(SEEN_EVENTS_STORE_KEY);
}

async function deleteEndpointOrWarn({
  site,
  apiKey,
  webhookId,
}: {
  site: string;
  apiKey: string;
  webhookId: string;
}): Promise<boolean> {
  try {
    await unsubscribeChargebeeWebhook({ site, apiKey, webhookId });
    return true;
  } catch (error) {
    console.warn(
      `Chargebee: could not delete webhook endpoint ${webhookId}; it is deleted the next time this flow's trigger is enabled`,
      error instanceof Error ? error.message : error
    );
    return false;
  }
}

async function listEndpointIdsForUrl({
  site,
  apiKey,
  webhookUrl,
}: {
  site: string;
  apiKey: string;
  webhookUrl: string;
}): Promise<string[]> {
  const ids: string[] = [];
  let offset: string | null = null;
  for (let page = 0; page < MAX_ENDPOINT_LIST_PAGES; page++) {
    const result = await fetchEndpointPage({ site, apiKey, offset });
    if (result === undefined) {
      return ids;
    }
    for (const endpoint of result.items) {
      if (endpoint['url'] === webhookUrl && typeof endpoint['id'] === 'string') {
        ids.push(endpoint['id']);
      }
    }
    if (result.next_offset === null) {
      return ids;
    }
    offset = result.next_offset;
  }
  return ids;
}

async function fetchEndpointPage({
  site,
  apiKey,
  offset,
}: {
  site: string;
  apiKey: string;
  offset: string | null;
}): Promise<ChargebeeListResult<Record<string, unknown>> | undefined> {
  try {
    const response = await chargebeeRequest<unknown>({
      site,
      apiKey,
      method: HttpMethod.GET,
      path: '/webhook_endpoints',
      query: { limit: ENDPOINT_LIST_PAGE_SIZE, offset: offset ?? undefined },
      operation: 'list webhook endpoints',
    });
    return parseListResponse({
      body: response,
      operation: 'list webhook endpoints',
      mapEntry: (entry) => pickRecord({ entry, key: 'webhook_endpoint' }),
    });
  } catch (error) {
    console.warn(
      'Chargebee: could not list webhook endpoints to remove leftovers for this flow',
      error instanceof Error ? error.message : error
    );
    return undefined;
  }
}

async function testWebhook({
  context,
  eventType,
}: {
  context: ChargebeeHookContext;
  eventType: string;
}): Promise<Record<string, unknown>[]> {
  return fetchRecentEvents({
    site: context.auth.props.site,
    apiKey: context.auth.props.api_key,
    eventType,
  });
}

async function runWebhook({
  context,
  eventType,
}: {
  context: ChargebeeRunContext;
  eventType: string;
}): Promise<unknown[]> {
  const registration = await context.store.get<unknown>(WEBHOOK_STORE_KEY);
  if (!isRegistration(registration)) {
    return [];
  }
  const authorized = verifyBasicAuth({
    headers: context.payload.headers ?? {},
    username: registration.username,
    password: registration.password,
  });
  if (!authorized) {
    return [];
  }
  const body = context.payload.body;
  if (!isRecord(body) || body['event_type'] !== eventType) {
    return [];
  }
  const eventId = body['id'];
  if (typeof eventId === 'string' && eventId.length > 0) {
    const markerKey = `${SEEN_EVENT_KEY_PREFIX}${eventId}`;
    const stored = await context.store.get<unknown>(SEEN_EVENTS_STORE_KEY);
    const seen = Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [];
    const marker = await context.store.get<unknown>(markerKey);
    if (seen.includes(eventId) || (marker !== null && marker !== undefined)) {
      return [];
    }
    await context.store.put(markerKey, true);
    const next = [...seen.filter((id) => id !== eventId), eventId];
    const evicted = next.slice(0, Math.max(0, next.length - MAX_SEEN_EVENTS));
    await context.store.put(SEEN_EVENTS_STORE_KEY, next.slice(-MAX_SEEN_EVENTS));
    for (const id of evicted) {
      await context.store.delete(`${SEEN_EVENT_KEY_PREFIX}${id}`);
    }
    return [{ ...body, [DEDUPE_KEY_PROPERTY]: `chargebee:${eventId}` }];
  }
  return [body];
}

async function subscribeChargebeeWebhook({
  site,
  apiKey,
  webhookUrl,
  eventType,
}: {
  site: string;
  apiKey: string;
  webhookUrl: string;
  eventType: string;
}): Promise<ChargebeeWebhookRegistration> {
  const username = `ap_${randomBytes(8).toString('hex')}`;
  const password = randomBytes(24).toString('hex');
  const response = await chargebeeRequest<unknown>({
    site,
    apiKey,
    method: HttpMethod.POST,
    path: '/webhook_endpoints',
    operation: 'create webhook endpoint',
    body: buildWebhookEndpointBody({ webhookUrl, eventType, username, password }),
  }).catch((error: unknown) => {
    if (isEndpointLimitError(error)) {
      throw new Error(WEBHOOK_LIMIT_MESSAGE);
    }
    throw error;
  });
  const endpoint = isRecord(response) ? response['webhook_endpoint'] : undefined;
  const endpointId = isRecord(endpoint) ? endpoint['id'] : undefined;
  if (typeof endpointId !== 'string' || endpointId.length === 0) {
    throw new Error(
      'Chargebee create webhook endpoint returned an unexpected response (no webhook_endpoint.id).'
    );
  }
  return { endpointId, username, password };
}

function isEndpointLimitError(error: unknown): boolean {
  return (
    error instanceof ChargebeeApiError &&
    error.httpStatus === 400 &&
    /maximum number of allowed webhook endpoints/i.test(error.message)
  );
}

function buildWebhookEndpointBody({
  webhookUrl,
  eventType,
  username,
  password,
}: {
  webhookUrl: string;
  eventType: string;
  username: string;
  password: string;
}): Record<string, string> {
  return {
    name: `Activepieces ${eventType} ${randomBytes(4).toString('hex')}`.slice(0, 50),
    url: webhookUrl,
    api_version: 'v2',
    'enabled_events[0]': eventType,
    basic_auth_username: username,
    basic_auth_password: password,
  };
}

async function unsubscribeChargebeeWebhook({
  site,
  apiKey,
  webhookId,
}: {
  site: string;
  apiKey: string;
  webhookId: string;
}): Promise<void> {
  try {
    await chargebeeRequest<unknown>({
      site,
      apiKey,
      method: HttpMethod.POST,
      path: `/webhook_endpoints/${encodeURIComponent(webhookId)}/delete`,
      operation: 'delete webhook endpoint',
    });
  } catch (error) {
    if (error instanceof ChargebeeApiError && error.httpStatus === 404) {
      return;
    }
    throw error;
  }
}

async function fetchRecentEvents({
  site,
  apiKey,
  eventType,
}: {
  site: string;
  apiKey: string;
  eventType: string;
}): Promise<Record<string, unknown>[]> {
  const response = await chargebeeRequest<unknown>({
    site,
    apiKey,
    method: HttpMethod.GET,
    path: '/events',
    query: { limit: 5, 'event_type[is]': eventType },
    operation: 'list events',
  });
  return parseListResponse({
    body: response,
    operation: 'list events',
    mapEntry: (entry) => pickRecord({ entry, key: 'event' }),
  }).items;
}

function verifyBasicAuth({
  headers,
  username,
  password,
}: {
  headers: Record<string, string>;
  username: string;
  password: string;
}): boolean {
  const headerEntry = Object.entries(headers).find(
    ([key]) => key.toLowerCase() === 'authorization'
  );
  const header = headerEntry ? String(headerEntry[1]) : '';
  const match = /^Basic\s+(.+)$/i.exec(header.trim());
  if (!match) {
    return false;
  }
  const received = Buffer.from(Buffer.from(match[1], 'base64').toString('utf8'));
  const expected = Buffer.from(`${username}:${password}`);
  if (received.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(received, expected);
}

function isRegistration(value: unknown): value is ChargebeeWebhookRegistration {
  return (
    isRecord(value) &&
    typeof value['endpointId'] === 'string' &&
    typeof value['username'] === 'string' &&
    typeof value['password'] === 'string'
  );
}

function buildSampleEvent({
  id,
  eventType,
  content,
}: {
  id: string;
  eventType: string;
  content: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    id,
    occurred_at: 1776067864,
    source: 'admin_console',
    object: 'event',
    api_version: 'v2',
    event_type: eventType,
    webhook_status: 'not_applicable',
    content,
  };
}

const WEBHOOK_STORE_KEY = '_chargebee_webhook_registration';
const LEGACY_PENDING_DELETE_STORE_KEY = '_chargebee_webhook_pending_delete';
const ENDPOINT_LIST_PAGE_SIZE = 99;
const MAX_ENDPOINT_LIST_PAGES = 20;
const SEEN_EVENTS_STORE_KEY = '_chargebee_seen_events';
const MAX_SEEN_EVENTS = 200;
const SEEN_EVENT_KEY_PREFIX = '_chargebee_seen_event_';
const WEBHOOK_LIMIT_MESSAGE =
  'Chargebee allows 5 webhook endpoints per site and this site already has 5. Disable another flow that uses a Chargebee trigger, or remove an endpoint in Chargebee under Settings > Configure Chargebee > Webhooks, then try again.';

const sampleCustomer = {
  id: '16CRibSRmYtDa1Ab',
  first_name: 'John',
  last_name: 'Doe',
  email: 'john@example.com',
  company: 'Acme Inc',
  auto_collection: 'on',
  net_term_days: 0,
  allow_direct_debit: false,
  created_at: 1517505731,
  updated_at: 1517505731,
  taxability: 'taxable',
  preferred_currency_code: 'USD',
  card_status: 'no_card',
  deleted: false,
  object: 'customer',
  billing_address: {
    first_name: 'John',
    last_name: 'Doe',
    line1: 'PO Box 9999',
    city: 'Walnut',
    state: 'California',
    zip: '91789',
    country: 'US',
    object: 'billing_address',
  },
};

const sampleSubscription = {
  id: '16CRibSRmYtDa1Ab',
  customer_id: '16CRibSRmYtDa1Ab',
  status: 'active',
  currency_code: 'USD',
  billing_period: 1,
  billing_period_unit: 'month',
  current_term_start: 1612890920,
  current_term_end: 1615310120,
  next_billing_at: 1615310120,
  created_at: 1612890920,
  started_at: 1612890920,
  activated_at: 1612890920,
  mrr: 1000,
  due_invoices_count: 0,
  deleted: false,
  object: 'subscription',
  subscription_items: [
    {
      item_price_id: 'basic-USD-monthly',
      item_type: 'plan',
      quantity: 1,
      unit_price: 1000,
      amount: 1000,
      object: 'subscription_item',
    },
  ],
};

const sampleInvoice = {
  id: '9',
  customer_id: '16CRibSRmYtDa1Ab',
  subscription_id: '16CRibSRmYtDa1Ab',
  status: 'paid',
  currency_code: 'USD',
  total: 1000,
  amount_paid: 1000,
  amount_due: 0,
  date: 1612890920,
  due_date: 1612890920,
  paid_at: 1612890920,
  object: 'invoice',
  line_items: [
    {
      id: 'li_16CRibSRmYtDf1Ad',
      description: 'Basic USD Monthly',
      entity_type: 'plan_item_price',
      entity_id: 'basic-USD-monthly',
      quantity: 1,
      unit_amount: 1000,
      amount: 1000,
      object: 'line_item',
    },
  ],
};

const sampleTransaction = {
  id: 'txn_16CRibSRmYtDi1Ag',
  customer_id: '16CRibSRmYtDa1Ab',
  subscription_id: '16CRibSRmYtDa1Ab',
  type: 'payment',
  status: 'success',
  amount: 1000,
  currency_code: 'USD',
  payment_method: 'card',
  gateway: 'chargebee',
  date: 1612890920,
  object: 'transaction',
};

type ChargebeeWebhookRegistration = {
  endpointId: string;
  username: string;
  password: string;
};

type ChargebeeHookContext = {
  auth: { props: { site: string; api_key: string } };
  store: Store;
  webhookUrl: string;
};

type ChargebeeRunContext = {
  store: Store;
  payload: { headers?: Record<string, string>; body: unknown };
};

export const chargebeeWebhook = {
  enableWebhook,
  disableWebhook,
  testWebhook,
  runWebhook,
  subscribeChargebeeWebhook,
  unsubscribeChargebeeWebhook,
  fetchRecentEvents,
  verifyBasicAuth,
  buildWebhookEndpointBody,
  buildSampleEvent,
  sampleCustomer,
  sampleSubscription,
  sampleInvoice,
  sampleTransaction,
  WEBHOOK_STORE_KEY,
  WEBHOOK_LIMIT_MESSAGE,
};
export type { ChargebeeWebhookRegistration };
