import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { xpostAuth } from '../auth';
import { xpostClient } from '../common/client';
import { xpostProps } from '../common/props';

export const getPostMetrics = createAction({
  auth: xpostAuth,
  name: 'get_post_metrics',
  classification: 'READ',
  displayName: 'Get Post Metrics',
  description: 'Views, likes, comments, shares and more for a published post, one row per account.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns engagement for one published xpost post, one row per account. An empty list means the numbers have not synced yet; a null number means that network does not report it. Read-only.',
    idempotent: true,
  },
  props: {
    postId: xpostProps.post({ description: 'A post that has gone out.' }),
  },
  async run({ auth, propsValue }) {
    const response = await xpostClient.request<{ data: MetricsRow[] }>({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: '/metrics',
      queryParams: { post_id: propsValue.postId },
    });
    return response.data.map((row) => ({
      platform: row.platform,
      username: row.username ?? null,
      post_url: row.platform_url ?? null,
      posted_at: row.posted_at ?? null,
      views: row.views ?? null,
      likes: row.likes ?? null,
      comments: row.comments ?? null,
      shares: row.shares ?? null,
      reach: row.reach ?? null,
      saves: row.saves ?? null,
      engagement: row.engagement ?? null,
    }));
  },
});

type MetricsRow = {
  platform: string;
  username?: string;
  platform_url?: string | null;
  posted_at?: string | null;
  views?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  reach?: number | null;
  saves?: number | null;
  engagement?: number | null;
};
