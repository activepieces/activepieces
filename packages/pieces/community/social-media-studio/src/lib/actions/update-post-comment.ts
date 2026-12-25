import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const updatePostComment = createAction({
  auth: socialMediaStudioAuth,
  name: 'update_post_comment',
  classification: 'WRITE',
  displayName: 'Update Team Note',
  description: 'Changes the text of an internal team note.',
  audience: 'both',
  aiMetadata: {
    description: 'Edit one of your own internal notes on a post.',
    idempotent: true,
  },
  props: {
    commentId: Property.ShortText({
      displayName: 'Comment ID',
      required: true,
      description: 'Note id (id from "List Team Notes on a Post")',
    }),
    content: Property.LongText({
      displayName: 'Content',
      required: true,
      description: 'New note text',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'update_post_comment',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
