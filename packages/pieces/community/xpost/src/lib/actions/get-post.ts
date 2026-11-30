import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { xpostAuth } from '../auth';
import { xpostClient } from '../common/client';
import { ReceiptResponse, xpostFormat } from '../common/format';
import { xpostProps } from '../common/props';

export const getPost = createAction({
  auth: xpostAuth,
  name: 'get_post',
  classification: 'READ',
  displayName: 'Get Post Delivery',
  description: 'See whether a post went out on each account, with the link to it or the reason it failed.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns the delivery receipt of one xpost post: its overall status and, per social account, whether it published, the live link, and the error when it failed. Use after Create Post to confirm it went out. Read-only, safe to retry.',
    idempotent: true,
  },
  props: {
    postId: xpostProps.post({ description: 'The post to check. Usually the ID from an earlier Create Post step.' }),
  },
  async run({ auth, propsValue }) {
    const receipt = await xpostClient.request<ReceiptResponse>({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: '/post-results',
      queryParams: { post_id: propsValue.postId },
    });
    const accounts = await xpostClient.accountLookup({ token: auth.secret_text });
    const deliveries = receipt.data.map((row) => xpostFormat.delivery({ row, accounts }));
    return {
      post_id: receipt.post_id,
      status: receipt.post_status,
      post_page_url: receipt.approval_url ?? null,
      post_urls: deliveries.map((d) => d.post_url).filter((url): url is string => url !== null).join(', '),
      failed_platforms: deliveries.filter((d) => d.status === 'failed').map((d) => d.platform ?? 'unknown').join(', '),
      deliveries,
    };
  },
});
