import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { addOrUpdateContact } from './lib/actions/add-or-update-contact';
import { blockSurveyAuth } from './lib/common/auth';
import { newSurveyResponse } from './lib/triggers/new-survey-response';

export const blocksurvey = createPiece({
  displayName: 'BlockSurvey',
  description: 'Privacy-first surveys and forms. Start flows from new responses and keep contact lists in sync.',
  auth: blockSurveyAuth,
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/blocksurvey.png',
  categories: [PieceCategory.FORMS_AND_SURVEYS],
  authors: ['blocksurvey'],
  actions: [addOrUpdateContact],
  triggers: [newSurveyResponse],
});
