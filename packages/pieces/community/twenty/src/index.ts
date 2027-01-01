import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { twentyAuth } from './lib/auth';
import { createContactAction } from './lib/actions/create-contact';
import { createCompanyAction } from './lib/actions/create-company';
import { createOpportunityAction } from './lib/actions/create-opportunity';
import { findPersonAction } from './lib/actions/find-person';
import { findCompanyAction } from './lib/actions/find-company';
import { updatePersonAction } from './lib/actions/update-person';
import { updateCompanyAction } from './lib/actions/update-company';
import { twentyCustomApiCall } from './lib/actions/custom-api-call';
import { twentyAiActions } from './lib/actions/ai';
import { newPersonTrigger } from './lib/triggers/new-person';
import { newCompanyTrigger } from './lib/triggers/new-company';

export { twentyAuth };

export const twenty = createPiece({
  displayName: 'Twenty',
  description: 'Open-source CRM platform.',
  auth: twentyAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/twenty.png',
  categories: [PieceCategory.SALES_AND_CRM],
  authors: ['Akash5908'],
  actions: [
    createContactAction,
    createCompanyAction,
    createOpportunityAction,
    findPersonAction,
    findCompanyAction,
    updatePersonAction,
    updateCompanyAction,
    ...twentyAiActions,
    twentyCustomApiCall,
  ],
  triggers: [newPersonTrigger, newCompanyTrigger],
});
