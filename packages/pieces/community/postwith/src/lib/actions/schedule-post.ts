import { createAction } from '@activepieces/pieces-framework';
import { postwithAuth } from '../common/auth';
import { postAction } from '../common/client';
import { postIdProp } from '../common/props';

export const schedulePostAction = createAction({
  auth: postwithAuth,
  name: 'schedule_post',
  displayName: 'Schedule Post',
  description: 'Schedules a draft so it goes out at its time.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      'Schedules a Postwith draft made by Create Post with "Schedule it" turned off. The post then goes out at the time set when it was made.',
    idempotent: true,
  },
  props: {
    postId: postIdProp,
  },
  async run(context) {
    return postAction(context.auth.secret_text, context.propsValue.postId, 'schedule');
  },
});
