import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { confirmOrderAction } from './lib/actions/confirm-order';
import { createOrderAction } from './lib/actions/create-order';
import { createTranscriptionAction } from './lib/actions/create-transcription';
import { createTranslationOrderAction } from './lib/actions/create-translation-order';
import { deleteTranscriptionAction } from './lib/actions/delete-transcription';
import { exportTranscriptionAction } from './lib/actions/export-transcription';
import { findTranscriptionsAction } from './lib/actions/find-transcriptions';
import { getExportAction } from './lib/actions/get-export';
import { getMeetingAction } from './lib/actions/get-meeting';
import { getMeetingSummaryAction } from './lib/actions/get-meeting-summary';
import { getOrderAction } from './lib/actions/get-order';
import { getTranscriptionAction } from './lib/actions/get-transcription';
import { getTranslationTaskAction } from './lib/actions/get-translation-task';
import { sendNotetakerToMeetingAction } from './lib/actions/send-notetaker-to-meeting';
import { translateTranscriptionAction } from './lib/actions/translate-transcription';
import { updateTranscriptionAction } from './lib/actions/update-transcription';
import { uploadFileAction } from './lib/actions/upload-file';
import { happyScribeAuth } from './lib/auth';
import { happyScribeApi } from './lib/common/client';
import { happyScribeMeetingTriggers } from './lib/triggers/meeting-events';
import { newTranscriptionTrigger } from './lib/triggers/new-transcription';
import { transcriptionCompletedTrigger } from './lib/triggers/transcription-completed';

export const happyScribe = createPiece({
  displayName: 'HappyScribe',
  description: 'Transcribe audio and video, make subtitles and translations, and send a notetaker to meetings.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/happy-scribe.png',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE, PieceCategory.CONTENT_AND_FILES],
  auth: happyScribeAuth,
  authors: ['joeworkman'],
  actions: [
    uploadFileAction,
    createTranscriptionAction,
    getTranscriptionAction,
    findTranscriptionsAction,
    updateTranscriptionAction,
    deleteTranscriptionAction,
    getMeetingSummaryAction,
    exportTranscriptionAction,
    getExportAction,
    translateTranscriptionAction,
    getTranslationTaskAction,
    createOrderAction,
    createTranslationOrderAction,
    getOrderAction,
    confirmOrderAction,
    sendNotetakerToMeetingAction,
    getMeetingAction,
    createCustomApiCallAction({
      baseUrl: () => happyScribeApi.BASE_URL,
      auth: happyScribeAuth,
      authMapping: async (auth) => ({ Authorization: `Bearer ${auth.secret_text}` }),
    }),
  ],
  triggers: [transcriptionCompletedTrigger, newTranscriptionTrigger, ...happyScribeMeetingTriggers],
});
