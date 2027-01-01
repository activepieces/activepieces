import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { getJobResult, skavioActions } from './lib/actions/actions';
import { skavioAuth } from './lib/auth';
import { SKAVIO_BASE_URL } from './lib/common/client';

export const skavio = createPiece({
  displayName: 'Skavio',
  description: 'Invoice data extraction, OCR, transcription, meeting minutes and PDF, Office and image tools.',
  minimumSupportedRelease: '0.82.0',
  logoUrl: 'https://cdn.activepieces.com/pieces/skavio.png',
  categories: [PieceCategory.CONTENT_AND_FILES, PieceCategory.ARTIFICIAL_INTELLIGENCE],
  auth: skavioAuth,
  authors: ['skavio-eu'],
  actions: [
    ...skavioActions,
    getJobResult,
    createCustomApiCallAction({
      baseUrl: () => SKAVIO_BASE_URL,
      auth: skavioAuth,
      authMapping: async (auth) => ({ Authorization: `Bearer ${auth.secret_text}` }),
    }),
  ],
  triggers: [],
});
