import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { generateImageAction } from './lib/actions/generate-image';
import { generateSpeechAction } from './lib/actions/generate-speech';
import { generateVideoAction } from './lib/actions/generate-video';
import { getPricingAction } from './lib/actions/get-pricing';
import { getVideoTaskAction } from './lib/actions/get-video-task';
import { lxmoneAuth } from './lib/common/auth';

export const lxmone = createPiece({
  displayName: 'lxmone.xyz',
  description:
    'Generate AI videos, images, and speech and look up live USD model pricing via lxmone.xyz.',
  auth: lxmoneAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://lxmone.xyz/logo.svg',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE],
  authors: ['wyun100'],
  actions: [
    generateVideoAction,
    getVideoTaskAction,
    generateImageAction,
    generateSpeechAction,
    getPricingAction,
  ],
  triggers: [],
});
