import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { zohoBooksAiActions } from './lib/actions/ai';
import { zohoBooksAuth } from './lib/auth';
import { zohoBooksClient } from './lib/common/client';

export const zohoBooks = createPiece({
  displayName: "Zoho Books",
  description: 'Comprehensive online accounting software for small businesses.',
  logoUrl: "https://cdn.activepieces.com/pieces/zoho-books.png",
  minimumSupportedRelease: '0.88.2',
  categories: [PieceCategory.ACCOUNTING],
  authors: ["ikus060"],
  auth: zohoBooksAuth,
  actions: [
    ...zohoBooksAiActions,
    createCustomApiCallAction({
      baseUrl: (auth) => (auth ? zohoBooksClient.baseUrl({ auth }) : ''),
      auth: zohoBooksAuth,
      authMapping: async (auth) => zohoBooksClient.authHeaders({ auth }),
      props: {
        url: {
          description: "Full URL, or a path after /books/v3 on your region's Zoho API.",
          placeholder: '/invoices',
        },
        queryParams: {
          description: 'Most endpoints need organization_id; GET /organizations lists yours.',
        },
        response_is_binary: {
          description: 'Turn on for PDFs and files, like /invoices/pdf or /invoices/print.',
        },
      },
    }),
  ],
  triggers: [],
});
