import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth, tryCatch } from '@activepieces/pieces-framework';
import { tthqRequest, TthqWorkspace } from './common/client';

export const trainingtrackerhqAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description:
    'Generate a workspace API key (tthq_live_...) in TrainingTrackerHQ under Settings -> Integrations.',
  required: true,
  validate: async ({ auth }) => {
    const { error } = await tryCatch(() =>
      tthqRequest<{ data: TthqWorkspace }>({
        apiKey: auth,
        method: HttpMethod.GET,
        path: '/me',
      })
    );

    if (error) {
      return {
        valid: false,
        error:
          'Invalid TrainingTrackerHQ API key. Verify the key in Settings -> Integrations and ensure your workspace has API access.',
      };
    }

    return { valid: true };
  },
  getConnectionIdentifier: async ({ auth }) => {
    const { data } = await tryCatch(() =>
      tthqRequest<{ data: TthqWorkspace }>({
        apiKey: auth,
        method: HttpMethod.GET,
        path: '/me',
      })
    );
    return data?.data.organizationName;
  },
});
