import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { getCredits } from './lib/actions/get-credits';
import { shareFile } from './lib/actions/share-file';
import { fileFerryAuth } from './lib/auth';

export const fileFerry = createPiece({
  displayName: 'FileFerry',
  description:
    'Share reports and files using temporary download links with optional password protection.',
  logoUrl: 'https://fileferry.tinysmartapps.com/assets/logo.svg',
  authors: ['mikando'],
  categories: [PieceCategory.CONTENT_AND_FILES],
  minimumSupportedRelease: '0.95.0',
  auth: fileFerryAuth,
  actions: [shareFile, getCredits],
  triggers: [],
});
