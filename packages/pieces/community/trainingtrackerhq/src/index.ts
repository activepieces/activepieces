import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { findEmployeeAction } from './lib/actions/find-employee';
import { getWorkspaceAction } from './lib/actions/get-workspace';
import { listExpiringCertificationsAction } from './lib/actions/list-expiring-certifications';
import { listTrainingProgramsAction } from './lib/actions/list-training-programs';
import { logTrainingCompletionAction } from './lib/actions/log-training-completion';
import { trainingtrackerhqAuth } from './lib/auth';
import { TTHQ_BASE_URL } from './lib/common/client';
import { newExpiringCertificationTrigger } from './lib/triggers/new-expiring-certification';

export const trainingtrackerhq = createPiece({
  displayName: 'TrainingTrackerHQ',
  description:
    'Track employee training compliance, watch expiring certifications, and log completions automatically.',
  auth: trainingtrackerhqAuth,
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/trainingtrackerhq.png',
  authors: ['aruoyiz'],
  categories: [PieceCategory.HUMAN_RESOURCES, PieceCategory.PRODUCTIVITY],
  actions: [
    getWorkspaceAction,
    findEmployeeAction,
    listExpiringCertificationsAction,
    listTrainingProgramsAction,
    logTrainingCompletionAction,
    createCustomApiCallAction({
      auth: trainingtrackerhqAuth,
      baseUrl: () => TTHQ_BASE_URL,
      props: {
        url: {
          description: `Full URL, or a path relative to ${TTHQ_BASE_URL}`,
          placeholder: '/records/expiring?days=30',
        },
      },
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: [newExpiringCertificationTrigger],
});
