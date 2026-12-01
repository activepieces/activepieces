import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';

import { argorantAuth } from './lib/auth';
import { BASE_URL } from './lib/common/client';
import { searchPeopleAction } from './lib/actions/search-people';
import { revealPeopleAction } from './lib/actions/reveal-people';
import { findEmailAction } from './lib/actions/find-email';
import { verifyEmailAction } from './lib/actions/verify-email';
import { enrichAction } from './lib/actions/enrich';
import { addLeadToCampaignAction } from './lib/actions/add-lead-to-campaign';
import { createListAction, addPeopleToListAction, exportListAction, getExportAction } from './lib/actions/lists';
import { setReplyStatusAction } from './lib/actions/set-reply-status';
import { argorantTriggers } from './lib/triggers';

export const argorant = createPiece({
  displayName: 'Argorant',
  description:
    'B2B contact data and cold email in one place: find decision makers, get checked work emails and run outreach campaigns.',
  auth: argorantAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://argorant.com/argorant-favicon-padded-white-512.png',
  categories: [PieceCategory.SALES_AND_CRM, PieceCategory.MARKETING],
  authors: ['argorant'],
  actions: [
    searchPeopleAction,
    revealPeopleAction,
    findEmailAction,
    verifyEmailAction,
    enrichAction,
    addLeadToCampaignAction,
    createListAction,
    addPeopleToListAction,
    exportListAction,
    getExportAction,
    setReplyStatusAction,
    createCustomApiCallAction({
      auth: argorantAuth,
      baseUrl: () => BASE_URL,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: argorantTriggers,
});
