import { createAction, Property } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';
import { reapProps } from '../common/props';

export const getProjectClipsAction = createAction({
  auth: reapAuth,
  name: 'get_project_clips',
  displayName: 'Get Project Clips',
  description: 'List the clips Reap made in a project, with their download links',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists the clips of one Reap project with title, caption, download link, length and virality score. A project has clips only once its status is completed, so check Get Project Status first. A clip link shows the current clip only while the clip status is completed. Safe to repeat.',
    idempotent: true,
  },
  props: {
    projectId: reapProps.project({ description: 'The project whose clips you want.' }),
    limit: Property.Number({
      displayName: 'Maximum Clips',
      description: 'The most clips to return.',
      required: false,
      defaultValue: 50,
    }),
  },
  async run({ auth, propsValue }) {
    const clips = await reapApi.list({
      apiKey: auth.secret_text,
      path: '/get-project-clips',
      key: 'clips',
      query: { projectId: reapApi.text(propsValue.projectId) },
      limit: Math.max(1, propsValue.limit ?? 50),
    });
    return clips.map(reapApi.clip);
  },
});
