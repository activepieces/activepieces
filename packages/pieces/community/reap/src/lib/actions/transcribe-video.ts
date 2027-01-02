import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';
import { reapProps } from '../common/props';

export const transcribeVideoAction = createAction({
  auth: reapAuth,
  name: 'transcribe_video',
  displayName: 'Transcribe Video',
  description: 'Get the spoken words of a video or audio file as text and subtitles',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Starts a Reap transcription project for one video or audio of 3 seconds to 2 hours, from a link or from an Upload ID, never both. Returns at once with the project ID while Reap works. Once the project is completed, the Project Finished trigger and Find Projects give its links to the transcript as JSON, SRT, VTT, CSV and plain text. Each call starts a new project and uses credits.',
    idempotent: false,
  },
  props: {
    sourceUrl: reapProps.sourceUrl({ displayName: 'Video Link', description: 'The link of the video or audio, for example a YouTube link.' }),
    uploadId: reapProps.uploadId(),
    language: reapProps.language(),
    translationLanguage: reapProps.translationLanguage({ description: 'Translate the transcript into this language. Leave empty to keep the spoken language.' }),
    transcriptionScript: reapProps.transcriptionScript(),
  },
  async run({ auth, propsValue }) {
    const project = await reapApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/create-transcription',
      body: {
        ...reapApi.source({ sourceUrl: propsValue.sourceUrl, uploadId: propsValue.uploadId, linkName: 'Video Link' }),
        language: reapApi.text(propsValue.language),
        translationLanguage: reapApi.text(propsValue.translationLanguage),
        transcriptionScript: propsValue.transcriptionScript ?? undefined,
      },
    });
    return reapApi.project(project);
  },
});
