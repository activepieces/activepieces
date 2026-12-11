import { createPiece, PieceAuth } from '@activepieces/pieces-framework';

export const epasscard = createPiece({
  displayName: 'Epasscard',
  description: '',
  auth: PieceAuth.None(),
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/epasscard.png',
  authors: [],
  actions: [],
  triggers: [],
});
