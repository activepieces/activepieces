import { createAction, Property } from '@activepieces/pieces-framework';
import { pulsepostAuth } from '../common/auth';
import { pulsepostApi } from '../common/client';

export const deletePost = createAction({
  auth: pulsepostAuth,
  name: 'delete_post',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Post',
  description: 'Delete a draft or scheduled post',
  audience: 'both',
  aiMetadata: {
    description:
      'Deletes a PulsePost post by its id, or all posts of a group when ID Type is Group. Use it to cancel a draft or a scheduled post; the id comes from Create Post, List Posts or the New Post trigger. Effectively idempotent.',
    idempotent: true,
  },
  props: {
    postId: Property.ShortText({
      displayName: 'Post ID',
      description:
        'The post id from Create Post, List Posts or the New Post trigger.',
      required: true,
    }),
    idType: Property.StaticDropdown({
      displayName: 'ID Type',
      description:
        'Delete a single post, or every post in a group (classic API keys only).',
      required: false,
      defaultValue: 'post',
      options: {
        options: [
          { label: 'Post ID', value: 'post' },
          { label: 'Group ID', value: 'group' },
        ],
      },
    }),
  },
  async run(context) {
    const postId = context.propsValue.postId.trim();
    const byGroup = context.propsValue.idType === 'group';
    const result = await pulsepostApi.deletePost({
      connection: {
        apiKey: context.auth.props.api_key,
        baseUrl: context.auth.props.base_url,
      },
      postId,
      byGroup,
    });
    return {
      id: postId,
      deleted: true,
      id_type: byGroup ? 'group' : 'post',
      result,
    };
  },
});
