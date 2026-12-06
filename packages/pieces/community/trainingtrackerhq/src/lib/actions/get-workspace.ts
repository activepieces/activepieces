import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { trainingtrackerhqAuth } from '../auth';
import { tthqRequest, TthqWorkspace } from '../common/client';

export const getWorkspaceAction = createAction({
  auth: trainingtrackerhqAuth,
  name: 'get_workspace',
  classification: 'READ',
  displayName: 'Get Workspace',
  description: 'Retrieve the authenticated TrainingTrackerHQ workspace details.',
  audience: 'both',
  aiMetadata: {
    description:
      'Retrieves metadata for the connected TrainingTrackerHQ workspace (organizationId, organizationName, and credentialId). Read-only and idempotent.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    const res = await tthqRequest<{ data: TthqWorkspace }>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/me',
    });
    return res.data;
  },
});
