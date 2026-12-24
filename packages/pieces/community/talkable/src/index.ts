import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import {
  anonymizePerson,
  createEvent,
  createEventsBatch,
  createPurchase,
  createPurchasesBatch,
  findCoupon,
  findPerson,
  getLoyaltyRedeemActions,
  refund,
  unsubscribePerson,
  updatePerson,
  updateReferralStatus,
  claimOffer,
} from './lib/actions';
import { talkableAuth } from './lib/common/auth';
import { TALKABLE_API_URL } from './lib/common/constants';

export { talkableAuth };

export const talkable = createPiece({
  displayName: 'Talkable',
  description: 'Referral marketing programs that drive revenue',

  auth: talkableAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl:
    'https://www.talkable.com/wp-content/uploads/2021/12/talkable-favicon.svg',
  authors: ["Vitalini","kishanprmr","MoShizzle","abuaboud"],
  categories: [PieceCategory.MARKETING],
  actions: [
    findPerson,
    findCoupon,
    updatePerson,
    anonymizePerson,
    unsubscribePerson,
    createPurchase,
    createPurchasesBatch,
    createEvent,
    createEventsBatch,
    refund,
    getLoyaltyRedeemActions,
    updateReferralStatus,
    claimOffer,
    createCustomApiCallAction({
      baseUrl: () => TALKABLE_API_URL,
      auth: talkableAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.props.api_key}`,
      }),
    }),
  ],
  triggers: [],
});

