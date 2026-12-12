import { createHmac, timingSafeEqual } from 'crypto';
import { Store } from '@activepieces/pieces-framework';
import { totalcmsApi, totalcmsHelpers, TotalCmsConnection } from './client';

const STORE_KEY = 'totalcms_webhook';
const SIGNATURE_HEADER = 'x-totalcms-signature';
const TEST_ITEMS = 5;
const TEST_COLLECTIONS = 5;

export const totalcmsWebhooks = {
  enable,
  disable,
  receive,
  sample,
  dataOf,
  CREATED: 'object.created',
  UPDATED: 'object.updated',
  DELETED: 'object.deleted',
};

async function enable({
  auth,
  store,
  webhookUrl,
  name,
  events,
  collections,
  instant,
}: {
  auth: TotalCmsConnection;
  store: Store;
  webhookUrl: string;
  name: string;
  events: string[];
  collections: string[];
  instant: boolean;
}): Promise<void> {
  await disable({ auth, store });
  const webhook = await totalcmsApi.createWebhook({ auth, name, url: webhookUrl, events, collections, instant });
  await store.put(STORE_KEY, webhook);
}

async function disable({ auth, store }: { auth: TotalCmsConnection; store: Store }): Promise<void> {
  const webhook = await readWebhook({ store });
  if (webhook === null) {
    return;
  }
  await totalcmsApi.deleteWebhook({ auth, id: webhook.id });
  await store.delete(STORE_KEY);
}

async function receive({ store, payload }: { store: Store; payload: IncomingWebhook }): Promise<TotalCmsEvent | null> {
  const webhook = await readWebhook({ store });
  const signature = payload.headers[SIGNATURE_HEADER];
  const body = payload.body;
  if (webhook === null || typeof payload.rawBody !== 'string' || typeof signature !== 'string') {
    return null;
  }
  const expected = Buffer.from(`sha256=${createHmac('sha256', webhook.secret).update(payload.rawBody).digest('hex')}`);
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  if (!totalcmsHelpers.isRecord(body) || typeof body['event'] !== 'string' || typeof body['collection'] !== 'string') {
    return null;
  }
  return {
    event: body['event'],
    collection: body['collection'],
    id: String(body['id'] ?? ''),
    object: totalcmsHelpers.isRecord(body['object']) ? body['object'] : null,
    previous: totalcmsHelpers.isRecord(body['previous']) ? body['previous'] : null,
    data: totalcmsHelpers.isRecord(body['data']) ? body['data'] : {},
  };
}

function dataOf(event: TotalCmsEvent): Record<string, unknown> {
  const lines = event.data['lines'];
  return {
    collection: event.collection,
    ...event.data,
    ...(totalcmsHelpers.isRecord(lines)
      ? { lines: Object.entries(lines).map(([id, line]) => ({ id, ...(totalcmsHelpers.isRecord(line) ? line : {}) })) }
      : {}),
  };
}

async function sample({
  auth,
  collections,
  keep,
}: {
  auth: TotalCmsConnection;
  collections: string[];
  keep: (object: Record<string, unknown>) => boolean;
}): Promise<Record<string, unknown>[]> {
  const watched = collections.length > 0 ? collections : (await totalcmsApi.listCollections({ auth })).map((item) => item.id);
  const found = await Promise.all(
    watched.slice(0, TEST_COLLECTIONS).map((collection) => sampleOf({ auth, collection, keep })),
  );
  return found.flat().slice(0, TEST_ITEMS);
}

async function sampleOf({
  auth,
  collection,
  keep,
}: {
  auth: TotalCmsConnection;
  collection: string;
  keep: (object: Record<string, unknown>) => boolean;
}): Promise<Record<string, unknown>[]> {
  const page = await totalcmsApi.queryObjects({ auth, collection, limit: TEST_ITEMS * 4, offset: 0 });
  const ids = page.objects.map((item) => String(item['id'] ?? '')).filter((id) => id.length > 0);
  const loaded = await Promise.all(ids.map((id) => totalcmsApi.findObject({ auth, collection, id })));
  return loaded
    .filter((object) => object !== null)
    .filter(keep)
    .slice(0, TEST_ITEMS)
    .map((object) => ({ collection, ...object }));
}

async function readWebhook({ store }: { store: Store }): Promise<{ id: string; secret: string } | null> {
  const value = await store.get<unknown>(STORE_KEY);
  if (!totalcmsHelpers.isRecord(value) || typeof value['id'] !== 'string' || typeof value['secret'] !== 'string') {
    return null;
  }
  return { id: value['id'], secret: value['secret'] };
}

type IncomingWebhook = { body: unknown; rawBody?: unknown; headers: Record<string, string> };

export type TotalCmsEvent = {
  event: string;
  collection: string;
  id: string;
  object: Record<string, unknown> | null;
  previous: Record<string, unknown> | null;
  data: Record<string, unknown>;
};
