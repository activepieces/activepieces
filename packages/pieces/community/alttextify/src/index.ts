import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { alttextifyAuth } from './lib/common/auth';
import { generateAltTextAction } from './lib/actions/generate-alt-text';
import { getImageAction } from './lib/actions/get-image';
import { listImagesAction } from './lib/actions/list-images';
import { deleteImageAction } from './lib/actions/delete-image';
import { customApiCallAction } from './lib/actions/custom-api-call';
import { newAltTextGeneratedTrigger } from './lib/triggers/new-alt-text-generated';

export const alttextify = createPiece({
  displayName: 'AltTextify',
  categories: [PieceCategory.PRODUCTIVITY],
  auth: alttextifyAuth,
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/alttextify.png',
  authors: ['kishanprmr'],
  actions: [
    generateAltTextAction,
    getImageAction,
    listImagesAction,
    deleteImageAction,
    customApiCallAction,
  ],
  triggers: [newAltTextGeneratedTrigger],
});
