import { HttpMethod } from '@activepieces/pieces-common';
import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { xpostAuth } from '../auth';
import { xpostClient } from './client';
import { FlatDelivery, FlatPost, PostRow, ReceiptResponse, xpostFormat } from './format';

function statusTrigger({
  name,
  displayName,
  description,
  aiDescription,
  statuses,
  sampleData,
}: {
  name: string;
  displayName: string;
  description: string;
  aiDescription: string;
  statuses: string[];
  sampleData: PostEvent;
}) {
  return createTrigger({
    auth: xpostAuth,
    name,
    classification: 'READ',
    displayName,
    description,
    aiMetadata: { description: aiDescription },
    props: {},
    sampleData,
    type: TriggerStrategy.POLLING,
    async onEnable({ auth, store }) {
      const rows = await fetchPosts({ token: auth.secret_text, statuses, limit: WINDOW });
      await store.put(SEEN_KEY, rows.map((row) => row.id));
    },
    async onDisable({ store }) {
      await store.delete(SEEN_KEY);
    },
    async run({ auth, store }) {
      const token = auth.secret_text;
      const rows = await fetchPosts({ token, statuses, limit: WINDOW });
      const seen = (await store.get<string[]>(SEEN_KEY)) ?? [];
      const fresh = rows.filter((row) => !seen.includes(row.id));
      const remembered = [...fresh.map((row) => row.id), ...seen].slice(0, REMEMBER);
      await store.put(SEEN_KEY, remembered);
      return withDeliveries({ token, rows: fresh.reverse() });
    },
    async test({ auth }) {
      const token = auth.secret_text;
      const rows = await fetchPosts({ token, statuses, limit: 5 });
      return withDeliveries({ token, rows });
    },
  });
}

async function fetchPosts({
  token,
  statuses,
  limit,
}: {
  token: string;
  statuses: string[];
  limit: number;
}): Promise<PostRow[]> {
  const response = await xpostClient.request<{ data: PostRow[] }>({
    token,
    method: HttpMethod.GET,
    path: '/posts',
    queryParams: { status: statuses.join(','), limit: String(limit) },
  });
  return response.data;
}

async function withDeliveries({ token, rows }: { token: string; rows: PostRow[] }): Promise<PostEvent[]> {
  if (rows.length === 0) {
    return [];
  }
  const accounts = await xpostClient.accountLookup({ token });
  return rows.reduce<Promise<PostEvent[]>>(async (done, row) => {
    const receipt = await xpostClient.request<ReceiptResponse>({
      token,
      method: HttpMethod.GET,
      path: '/post-results',
      queryParams: { post_id: row.id },
    });
    const deliveries = receipt.data.map((delivery) => xpostFormat.delivery({ row: delivery, accounts }));
    return [
      ...(await done),
      {
        ...xpostFormat.post({ row }),
        post_page_url: receipt.approval_url ?? null,
        post_urls: deliveries.map((d) => d.post_url).filter((url): url is string => url !== null).join(', '),
        failed_platforms: deliveries.filter((d) => d.status === 'failed').map((d) => d.platform ?? 'unknown').join(', '),
        deliveries,
      },
    ];
  }, Promise.resolve([]));
}

const SEEN_KEY = 'xpost_seen_post_ids';
const WINDOW = 100;
const REMEMBER = 500;

export const xpostStatusTrigger = { statusTrigger };

export type PostEvent = FlatPost & {
  post_page_url: string | null;
  post_urls: string;
  failed_platforms: string;
  deliveries: FlatDelivery[];
};
