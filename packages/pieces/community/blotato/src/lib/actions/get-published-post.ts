import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { blotatoAuth } from '../common/auth';
import { blotatoApiCall, requireId } from '../common/client';

export const getPublishedPost = createAction({
  auth: blotatoAuth,
  name: 'get_published_post',
  classification: 'READ',
  displayName: 'Get Published Post',
  description: 'Retrieve a published post by its Published Post ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetches full details (content, mediaUrls, postUrl, platform, and original publish payload) for one published post by its ID from Find Published Posts or List Posts. Idempotent read.',
    idempotent: true,
  },
  props: {
    publishedPostId: Property.ShortText({
      displayName: 'Published Post ID',
      description:
        'The ID returned by Find Published Posts or a published item from List Posts.',
      required: true,
    }),
  },
  async run(context) {
    const id = requireId(
      context.propsValue.publishedPostId,
      'Published Post ID',
    );
    const response = await blotatoApiCall<{
      publishedPost?: Record<string, unknown>;
    }>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/published-posts/${encodeURIComponent(id)}`,
    });

    const post = response.body?.publishedPost ?? response.body;
    if (!post || typeof post !== 'object') {
      throw new Error('Blotato did not return the requested published post.');
    }
    return post;
  },
});
