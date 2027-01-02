import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { addCaptionsAction } from './lib/actions/add-captions';
import { createClipsAction } from './lib/actions/create-clips';
import { dubVideoAction } from './lib/actions/dub-video';
import { findProjectsAction } from './lib/actions/find-projects';
import { getClipAction } from './lib/actions/get-clip';
import { getPlanUsageAction } from './lib/actions/get-plan-usage';
import { getProjectClipsAction } from './lib/actions/get-project-clips';
import { getProjectStatusAction } from './lib/actions/get-project-status';
import { publishClipAction } from './lib/actions/publish-clip';
import { reframeVideoAction } from './lib/actions/reframe-video';
import { scheduleClipAction } from './lib/actions/schedule-clip';
import { transcribeVideoAction } from './lib/actions/transcribe-video';
import { uploadVideoAction } from './lib/actions/upload-video';
import { reapAuth } from './lib/auth';
import { reapApi } from './lib/common/client';
import { reapTriggers } from './lib/triggers/finished';

export const reap = createPiece({
  displayName: 'Reap',
  description: 'Turn long videos into short clips, with captions, reframing and dubbing.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/reap.png',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE, PieceCategory.CONTENT_AND_FILES],
  auth: reapAuth,
  authors: ['joeworkman'],
  actions: [
    uploadVideoAction,
    createClipsAction,
    addCaptionsAction,
    reframeVideoAction,
    dubVideoAction,
    transcribeVideoAction,
    getProjectStatusAction,
    getProjectClipsAction,
    getClipAction,
    findProjectsAction,
    publishClipAction,
    scheduleClipAction,
    getPlanUsageAction,
    createCustomApiCallAction({
      baseUrl: () => reapApi.BASE_URL,
      auth: reapAuth,
      authMapping: async (auth) => ({ Authorization: `Bearer ${auth.secret_text}` }),
    }),
  ],
  triggers: reapTriggers,
});
