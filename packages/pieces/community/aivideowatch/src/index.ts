import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceAuth } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/shared';
import { estimateClipCostAction } from './lib/actions/estimate-clip-cost';
import { getCheapestPlatformsAction } from './lib/actions/get-cheapest-platforms';
import { listModelsAction } from './lib/actions/list-models';
import { AIVIDEOWATCH_API_BASE } from './lib/common/api';

export const aivideowatch = createPiece({
  displayName: 'AIVideoWatch',
  description:
    'Live verified AI video output-second pricing ($/sec) across 90 platforms and 32 models (Seedance 2.5, HappyWan / Wan 4.0) with anti-deception billing audits.',
  auth: PieceAuth.None(),
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://aivideowatch.com/favicon.svg',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE, PieceCategory.DEVELOPER_TOOLS],
  authors: ['watchingyourback1'],
  actions: [
    getCheapestPlatformsAction,
    listModelsAction,
    estimateClipCostAction,
    createCustomApiCallAction({
      baseUrl: () => AIVIDEOWATCH_API_BASE,
      props: {
        url: {
          description: `Full URL, or a path relative to ${AIVIDEOWATCH_API_BASE} (e.g. /pricing.json or /models.json)`,
          defaultValue: '/pricing.json',
        },
        headers: {
          description: 'The AIVideoWatch public JSON API requires no authentication.',
        },
      },
    }),
  ],
  triggers: [],
});
