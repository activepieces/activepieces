import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { askAboutRecordingsAction } from './lib/actions/ask-about-recordings';
import { findRecordingsAction } from './lib/actions/find-recordings';
import { getImportAction } from './lib/actions/get-import';
import { getOutputAction } from './lib/actions/get-output';
import { getRecordingAction } from './lib/actions/get-recording';
import { getTranscriptAction } from './lib/actions/get-transcript';
import { getUrlTranscriptionAction } from './lib/actions/get-url-transcription';
import { importMediaAction } from './lib/actions/import-media';
import { listOutputsAction } from './lib/actions/list-outputs';
import { runPromptAction } from './lib/actions/run-prompt';
import { searchAction } from './lib/actions/search';
import { transcribeUrlAction } from './lib/actions/transcribe-url';
import { uploadRecordingAction } from './lib/actions/upload-recording';
import { castmagicAuth } from './lib/auth';
import { castmagicApi } from './lib/common/client';
import { castmagicEventTriggers } from './lib/triggers/events';
import { newRecordingTrigger } from './lib/triggers/new-recording';

export const castmagic = createPiece({
  displayName: 'Castmagic',
  description: 'Turn audio and video into transcripts and AI-written content.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/castmagic.png',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE, PieceCategory.CONTENT_AND_FILES],
  auth: castmagicAuth,
  authors: ['joeworkman'],
  actions: [
    importMediaAction,
    getImportAction,
    uploadRecordingAction,
    getRecordingAction,
    findRecordingsAction,
    getTranscriptAction,
    listOutputsAction,
    runPromptAction,
    getOutputAction,
    askAboutRecordingsAction,
    searchAction,
    transcribeUrlAction,
    getUrlTranscriptionAction,
    createCustomApiCallAction({
      baseUrl: () => castmagicApi.BASE_URL,
      auth: castmagicAuth,
      authMapping: async (auth) => ({ Authorization: `Bearer ${auth.secret_text}` }),
    }),
  ],
  triggers: [...castmagicEventTriggers, newRecordingTrigger],
});
