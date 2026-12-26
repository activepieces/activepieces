import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from '../common/client';
import { robinreachProps } from '../common/props';

export const reschedulePostAction = createAction({
  auth: robinreachAuth,
  name: 'reschedule_post',
  displayName: 'Reschedule Post',
  description: 'Move a scheduled post to a new time',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Moves a post to a new publish time. Works only on posts with the status scheduled; use Update Post for a draft.',
    idempotent: true,
  },
  props: {
    brandId: robinreachProps.brand({ description: 'Narrows the Post list to one brand. Leave empty to list the posts of every brand.' }),
    postId: robinreachProps.post({ description: 'The scheduled post to move.' }),
    publishTime: Property.DateTime({
      displayName: 'New Publish Time',
      description: 'A time without an offset is read in the timezone of the post.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const postId = robinreachApi.text(propsValue.postId);
    if (postId === undefined) {
      throw new Error('Post is required.');
    }
    return robinreachApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: `/posts/${postId}/reschedule`,
      brandId: robinreachApi.text(propsValue.brandId),
      body: { publish_time: propsValue.publishTime },
    });
  },
});
