import { createAction } from '@activepieces/pieces-framework';
import { postwithAuth } from '../common/auth';
import { postAction } from '../common/client';
import { postIdProp } from '../common/props';

export const cancelPostAction = createAction({
  auth: postwithAuth,
  name: 'cancel_post',
  displayName: 'Cancel Post',
  description: "Cancels a scheduled post before it goes out. Posts that are already live aren't changed.",
  classification: 'DESTRUCTIVE',
  audience: 'both',
  aiMetadata: {
    description:
      'Cancels a scheduled Postwith post by its postId so it does not go out. It does not delete posts that are already live on a network.',
    idempotent: true,
  },
  props: {
    postId: postIdProp,
  },
  async run(context) {
    return postAction(context.auth.secret_text, context.propsValue.postId, 'cancel');
  },
});
