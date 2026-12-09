import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/core-piece-types';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { leadboxerAuth } from './lib/auth';
import { LEADBOXER_BASE_URL } from './lib/common/client';
import { lookupIpAction } from './lib/actions/lookup-ip';
import { lookupDomainAction } from './lib/actions/lookup-domain';
import { lookupEmailAction } from './lib/actions/lookup-email';
import { findPeopleByPersonaAction } from './lib/actions/find-people-by-persona';
import { findWorkEmailAction } from './lib/actions/find-work-email';
import { getCreditBalanceAction } from './lib/actions/get-credit-balance';

export const leadboxer = createPiece({
  displayName: 'LeadBoxer',
  description:
    'B2B signals platform: identify the company behind an IP address, enrich company domains and work emails, and find people at a company by job title.',
  auth: leadboxerAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/leadboxer.png',
  authors: ['wartus'],
  categories: [PieceCategory.SALES_AND_CRM, PieceCategory.MARKETING],
  actions: [
    lookupIpAction,
    lookupDomainAction,
    lookupEmailAction,
    findPeopleByPersonaAction,
    findWorkEmailAction,
    getCreditBalanceAction,
    createCustomApiCallAction({
      auth: leadboxerAuth,
      baseUrl: () => LEADBOXER_BASE_URL,
      props: {
        url: {
          description: `Full URL, or a path relative to ${LEADBOXER_BASE_URL}`,
          placeholder: '/domain-lookup?domain=leadboxer.com',
        },
      },
      authMapping: async (auth) => ({
        'x-api-key': auth.secret_text,
      }),
    }),
  ],
  triggers: [],
});
