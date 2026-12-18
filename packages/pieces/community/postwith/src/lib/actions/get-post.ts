import { createAction } from '@activepieces/pieces-framework';
import { postwithAuth } from '../common/auth';
import { postAction } from '../common/client';
import { postIdProp } from '../common/props';

export const getPostAction = createAction({
  auth: postwithAuth,
  name: 'get_post',
  displayName: 'Get Post',
  description: "Gets a post: its status, when it goes out, and each account's version.",
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      'Reads one Postwith post by its postId: its status (draft, scheduled, publishing, published, partial, failed or cancelled), when it goes out, and the version made for each account.',
    idempotent: true,
  },
  props: {
    postId: postIdProp,
  },
  async run(context) {
    return postAction(context.auth.secret_text, context.propsValue.postId, 'get');
  },
});
