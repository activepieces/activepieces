import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { addAnnotationAction } from './lib/actions/add-annotation';
import { getReportAction } from './lib/actions/get-report';
import { getVisitorProfileAction } from './lib/actions/get-visitor-profile';
import { trackCartUpdateAction } from './lib/actions/track-cart-update';
import { trackDownloadAction } from './lib/actions/track-download';
import { trackEcommerceOrderAction } from './lib/actions/track-ecommerce-order';
import { trackEventAction } from './lib/actions/track-event';
import { trackGoalConversionAction } from './lib/actions/track-goal-conversion';
import { trackRefundAction } from './lib/actions/track-refund';
import { matomoAuth } from './lib/auth';

export const matomo = createPiece({
  displayName: 'Matomo',
  description: 'Open source alternative to Google Analytics',

  auth: matomoAuth,
  minimumSupportedRelease: '0.30.0',
  logoUrl: 'https://cdn.activepieces.com/pieces/matomo.png',
  categories: [PieceCategory.BUSINESS_INTELLIGENCE],
  authors: ["joeworkman","kishanprmr","MoShizzle","abuaboud"],
  actions: [
    addAnnotationAction,
    trackEcommerceOrderAction,
    trackCartUpdateAction,
    trackRefundAction,
    trackGoalConversionAction,
    trackEventAction,
    trackDownloadAction,
    getReportAction,
    getVisitorProfileAction,
    createCustomApiCallAction({
      baseUrl: (auth) => auth?.props.domain ?? '',
      auth: matomoAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.props.tokenAuth}`,
      }),
    }),
  ],
  triggers: [],
});

// Matomo API Docs: https://developer.matomo.org/api-reference/reporting-api
