import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const deletePostComment = createAction({
  auth: socialMediaStudioAuth,
  name: 'delete_post_comment',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Team Note',
  description: 'Deletes an internal team note.',
  audience: 'both',
  aiMetadata: {
    description:
      'Delete an internal note on a post: your own, or any note when you own the workspace.',
    idempotent: false,
  },
  props: {
    commentId: Property.ShortText({
      displayName: 'Comment ID',
      required: true,
      description: 'Note id (id from "List Team Notes on a Post")',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'delete_post_comment',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
