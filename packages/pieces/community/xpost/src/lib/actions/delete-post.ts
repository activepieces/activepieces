import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { xpostAuth } from '../auth';
import { xpostClient } from '../common/client';
import { xpostProps } from '../common/props';

export const deletePost = createAction({
  auth: xpostAuth,
  name: 'delete_post',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Post',
  description: 'Stop a post that has not gone out. A scheduled post is taken off the schedule and kept as a draft; a draft or failed post is deleted. Nothing already published is removed.',
  audience: 'both',
  aiMetadata: {
    description:
      'Stops an xpost post that has not been published: a scheduled post comes off the schedule and stays as a draft (unscheduled: true), a draft, rejected or failed post is deleted (deleted: true). It never removes a post that is already live on a network.',
    idempotent: false,
  },
  props: {
    postId: xpostProps.post({ description: 'The post to delete.' }),
  },
  async run({ auth, propsValue }) {
    const result = await xpostClient.request<{ deleted?: boolean; unscheduled?: boolean; status?: string; message?: string }>({
      token: auth.secret_text,
      method: HttpMethod.DELETE,
      path: `/posts/${encodeURIComponent(propsValue.postId)}`,
    });
    return {
      post_id: propsValue.postId,
      deleted: result.deleted === true,
      unscheduled: result.unscheduled === true,
      status: result.status ?? null,
      message: result.message ?? null,
    };
  },
});
