import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';
import { reapProps } from '../common/props';

export const getClipAction = createAction({
  auth: reapAuth,
  name: 'get_clip',
  displayName: 'Get Clip',
  description: 'Read one clip: its title, caption, download link and score',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads one clip of a Reap project by project ID and clip ID, with its status and download link. Use Get Project Clips instead to list every clip of a project. Safe to repeat.',
    idempotent: true,
  },
  props: {
    projectId: reapProps.project({ description: 'The project the clip belongs to.' }),
    clipId: reapProps.clip({ description: 'The clip to read.' }),
  },
  async run({ auth, propsValue }) {
    const clip = await reapApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: '/get-clip-details',
      query: { projectId: reapApi.text(propsValue.projectId), clipId: reapApi.text(propsValue.clipId) },
    });
    return reapApi.clip(clip);
  },
});
