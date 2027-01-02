import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { quickSopAuth } from './lib/auth';
import { QUICK_SOP_BASE_URL } from './lib/common/client';
import { addLicenceAction } from './lib/actions/add-licence';
import { addPersonAction } from './lib/actions/add-person';
import { assignSopAction } from './lib/actions/assign-sop';
import { closeCorrectiveActionAction } from './lib/actions/close-corrective-action';
import { findCheckSheetsAction } from './lib/actions/find-check-sheets';
import { findCorrectiveActionsAction } from './lib/actions/find-corrective-actions';
import { findLicencesAction } from './lib/actions/find-licences';
import { findOutstandingTrainingAction } from './lib/actions/find-outstanding-training';
import { getSopAction } from './lib/actions/get-sop';
import { getTrainingRecordAction } from './lib/actions/get-training-record';
import { raiseCorrectiveActionAction } from './lib/actions/raise-corrective-action';
import { recordSkillAssessmentAction } from './lib/actions/record-skill-assessment';
import { checkSheetCompletedTrigger } from './lib/triggers/check-sheet-completed';
import { checkSheetFailedTrigger } from './lib/triggers/check-sheet-failed';
import { correctiveActionFixedTrigger } from './lib/triggers/corrective-action-fixed';
import { licenceExpiredTrigger } from './lib/triggers/licence-expired';
import { licenceExpiringTrigger } from './lib/triggers/licence-expiring';
import { newSignoffTrigger } from './lib/triggers/new-signoff';
import { personJoinedTrigger } from './lib/triggers/person-joined';
import { problemReportedTrigger } from './lib/triggers/problem-reported';
import { skillSignedOffTrigger } from './lib/triggers/skill-signed-off';
import { sopPublishedTrigger } from './lib/triggers/sop-published';
import { sopWaitingForApprovalTrigger } from './lib/triggers/sop-waiting-for-approval';
import { trainingOverdueTrigger } from './lib/triggers/training-overdue';

export const quickSop = createPiece({
  displayName: 'Quick SOP',
  description:
    'SOPs, read-and-sign training, check sheets, skills matrix, licences and corrective actions for frontline teams.',
  auth: quickSopAuth,
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/quick-sop.png',
  authors: ['BoomChukkaLaka'],
  categories: [PieceCategory.PRODUCTIVITY, PieceCategory.HUMAN_RESOURCES],
  actions: [
    addPersonAction,
    assignSopAction,
    recordSkillAssessmentAction,
    addLicenceAction,
    raiseCorrectiveActionAction,
    closeCorrectiveActionAction,
    getSopAction,
    getTrainingRecordAction,
    findOutstandingTrainingAction,
    findLicencesAction,
    findCheckSheetsAction,
    findCorrectiveActionsAction,
    createCustomApiCallAction({
      auth: quickSopAuth,
      baseUrl: () => QUICK_SOP_BASE_URL,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: [
    newSignoffTrigger,
    trainingOverdueTrigger,
    checkSheetFailedTrigger,
    checkSheetCompletedTrigger,
    problemReportedTrigger,
    correctiveActionFixedTrigger,
    licenceExpiringTrigger,
    licenceExpiredTrigger,
    skillSignedOffTrigger,
    sopPublishedTrigger,
    sopWaitingForApprovalTrigger,
    personJoinedTrigger,
  ],
});
