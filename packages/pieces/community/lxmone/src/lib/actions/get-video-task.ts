import { createAction, Property } from '@activepieces/pieces-framework';
import { lxmoneAuth } from '../common/auth';
import { lxmoneClient, resolveApiKey } from '../common/client';

export const getVideoTaskAction = createAction({
  auth: lxmoneAuth,
  name: 'get_video_task',
  classification: 'READ',
  displayName: 'Get Video Task',
  description:
    'Retrieve the current status and output video URL of an lxmone.xyz video generation task.',
  audience: 'both',
  aiMetadata: {
    description:
      'Queries GET /v1/videos/{taskId} on lxmone.xyz to check video task progress, terminal status, and output video URL without incurring additional generation charges. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    taskId: Property.ShortText({
      displayName: 'Task ID',
      description: 'Video task ID returned by Generate Video.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const apiKey = resolveApiKey(auth);
    return await lxmoneClient.getVideoTask({
      apiKey,
      taskId: propsValue.taskId,
    });
  },
});
