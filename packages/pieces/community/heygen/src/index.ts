import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { createVideoFromTemplateAction } from './lib/actions/create-a-video-from-template';
import { retrieveTranslatedVideoStatus } from './lib/actions/retrieve-a-translated-video-status';
import { retrieveVideoStatusAction } from './lib/actions/retrieve-a-video-status';
import { retrieveSharableVideoUrlAction } from './lib/actions/retrieve-shareable-link-for-a-video';
import { uploadAssetAction } from './lib/actions/upload-an-asset';
import { translateVideoAction } from './lib/actions/translate-a-video';
import { listAvatarsAction } from './lib/actions/list-avatars';
import { listVoicesAction } from './lib/actions/list-voices';
import { listVideosAction } from './lib/actions/list-videos';
import { heygenCustomApiCall } from './lib/actions/custom-api-call';
import { videoGenerationCompletedTrigger } from './lib/triggers/video-generation-completed';
import { videoGenerationFailedTrigger } from './lib/triggers/video-generation-failed';

import { heygenAuth } from './lib/common/auth';

export const heygen = createPiece({
  displayName: 'HeyGen',
  description: 'Generate and manage AI avatar videos using HeyGen.',
  auth: heygenAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/heygen.jpg',
  authors: ['krushnarout', 'Angelebeats'],
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE],
  actions: [
    createVideoFromTemplateAction,
    retrieveTranslatedVideoStatus,
    retrieveVideoStatusAction,
    retrieveSharableVideoUrlAction,
    uploadAssetAction,
    translateVideoAction,
    listAvatarsAction,
    listVoicesAction,
    listVideosAction,
    heygenCustomApiCall,
  ],
  triggers: [videoGenerationCompletedTrigger, videoGenerationFailedTrigger],
});
