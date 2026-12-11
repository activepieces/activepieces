import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';
import { reapProps } from '../common/props';

export const getProjectStatusAction = createAction({
  auth: reapAuth,
  name: 'get_project_status',
  displayName: 'Get Project Status',
  description: 'Check whether Reap has finished a project',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads the current status of one Reap project and says in two yes/no fields whether it has finished and whether it succeeded. Use it to wait for a Create Clips, Add Captions, Reframe, Dub or Transcribe project before reading its results. Safe to repeat.',
    idempotent: true,
  },
  props: {
    projectId: reapProps.project({ description: 'The project to check.' }),
  },
  async run({ auth, propsValue }) {
    const status = await reapApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: '/get-project-status',
      query: { projectId: reapApi.text(propsValue.projectId) },
    });
    return {
      ...reapApi.row({ value: status, fields: ['projectId', 'projectType', 'source', 'status'] }),
      ...reapApi.outcome(status['status']),
    };
  },
});
