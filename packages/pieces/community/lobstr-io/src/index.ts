import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { findOperations } from './lib/actions/find-operations';
import { getBalance } from './lib/actions/get-balance';
import { getOperation } from './lib/actions/get-operation';
import { runOperation } from './lib/actions/run-operation';
import { runOperationById } from './lib/actions/run-operation-by-id';
import { sendFeedback } from './lib/actions/send-feedback';
import { lobstrIoAuth } from './lib/auth';
import { lobstrIoApi } from './lib/common';

export const lobstrIo = createPiece({
  displayName: 'lobstr.io',
  description:
    'Web data API: structured records from websites as JSON, the same fields every time, at a fixed price a call. Places and their reviews, homes and hotels, listings, products and their prices, posts and profiles.',
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/lobstr-io.png',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE, PieceCategory.BUSINESS_INTELLIGENCE],
  authors: ['sashaboulouds'],
  auth: lobstrIoAuth,
  actions: [
    runOperation,
    runOperationById,
    findOperations,
    getOperation,
    getBalance,
    sendFeedback,
    createCustomApiCallAction({
      baseUrl: () => lobstrIoApi.API_URL,
      auth: lobstrIoAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: [],
});
