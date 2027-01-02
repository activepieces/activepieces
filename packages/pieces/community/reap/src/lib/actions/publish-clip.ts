import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';
import { reapProps } from '../common/props';

export const publishClipAction = createAction({
  auth: reapAuth,
  name: 'publish_clip',
  displayName: 'Publish Clip',
  description: 'Post a finished clip to your social accounts right away. It goes public at once.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Posts one completed Reap clip to one or more connected social accounts immediately and publicly; it cannot be undone from here. Use Schedule Clip to post at a later time instead. Returns the post while it is still processing. Each call creates a new post, so a retry posts the clip twice.',
    idempotent: false,
  },
  props: {
    projectId: reapProps.project({ description: 'The project the clip belongs to.' }),
    clipId: reapProps.clip({ description: 'The clip to post. Its status must be completed.' }),
    integrations: reapProps.integrations(),
    ...reapProps.postText(),
  },
  async run({ auth, propsValue }) {
    const integrations = reapApi.strings(propsValue.integrations);
    if (integrations.length === 0) {
      throw new Error('Choose at least one social account to post to.');
    }
    const post = await reapApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/publish-clip',
      body: {
        projectId: reapApi.text(propsValue.projectId),
        clipId: reapApi.text(propsValue.clipId),
        integrations,
        ...reapApi.postText(propsValue),
      },
    });
    return reapApi.post(post);
  },
});
