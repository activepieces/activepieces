import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { automatumAuth } from './lib/auth';
import { baseUrl, getAccessToken } from './lib/common';
import { createCustomer, findCustomer, getCustomer, listCustomers } from './lib/actions/customers';
import { getPrivateOffer, getSubscription, listPrivateOffers, listSubscriptions } from './lib/actions/records';
import { submitMetering } from './lib/actions/submit-metering';
import {
  cancelledSubscription,
  failedMeteringEvent,
  newPrivateOffer,
  newSubscription,
  updatedSubscription,
} from './lib/triggers/marketplace-events';

export const automatum = createPiece({
  displayName: 'Automatum',
  description:
    'Sell on AWS, Azure and Google Cloud marketplaces. Manage marketplace customers, subscriptions, private offers and usage metering.',
  auth: automatumAuth,
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/automatum.png',
  categories: [PieceCategory.SALES_AND_CRM, PieceCategory.COMMERCE],
  authors: ['AeinEsk'],
  actions: [
    createCustomer,
    findCustomer,
    getCustomer,
    listCustomers,
    getSubscription,
    listSubscriptions,
    getPrivateOffer,
    listPrivateOffers,
    submitMetering,
    createCustomApiCallAction({
      auth: automatumAuth,
      baseUrl: (auth) => (auth ? baseUrl(auth.props) : ''),
      authMapping: async (auth) => ({
        Authorization: `Bearer ${await getAccessToken(auth.props)}`,
      }),
    }),
  ],
  triggers: [newSubscription, updatedSubscription, cancelledSubscription, newPrivateOffer, failedMeteringEvent],
});
