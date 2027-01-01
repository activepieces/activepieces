import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createDomainSearchAction } from './lib/actions/create-domain-search';
import { getCreditBalanceAction } from './lib/actions/get-credit-balance';
import { getDomainSearchAction } from './lib/actions/get-domain-search';
import { getFileVerificationAction } from './lib/actions/get-file-verification';
import { verifyEmailAction } from './lib/actions/verify-email';
import { verifyEmailFileAction } from './lib/actions/verify-email-file';
import { verifyEmailsAction } from './lib/actions/verify-emails';
import { billionverifyAuth } from './lib/auth';
import { BILLIONVERIFY_API_URL } from './lib/common/client';
import { domainSearchCompletedTrigger } from './lib/triggers/domain-search-completed';
import { fileVerificationCompletedTrigger } from './lib/triggers/file-verification-completed';
import { lowCreditBalanceTrigger } from './lib/triggers/low-credit-balance';

export const billionverify = createPiece({
  displayName: 'BillionVerify',
  description:
    'Verify email addresses in real time or in bulk, and find the emails published on a company website.',
  auth: billionverifyAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/billionverify.png',
  categories: [PieceCategory.MARKETING, PieceCategory.SALES_AND_CRM],
  authors: ['ikbear'],
  actions: [
    verifyEmailAction,
    verifyEmailsAction,
    verifyEmailFileAction,
    getFileVerificationAction,
    createDomainSearchAction,
    getDomainSearchAction,
    getCreditBalanceAction,
    createCustomApiCallAction({
      baseUrl: () => BILLIONVERIFY_API_URL,
      auth: billionverifyAuth,
      authMapping: async (auth) => ({
        'BV-API-KEY': auth.secret_text,
      }),
    }),
  ],
  triggers: [
    fileVerificationCompletedTrigger,
    domainSearchCompletedTrigger,
    lowCreditBalanceTrigger,
  ],
});
