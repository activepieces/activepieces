import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi, HappyScribeApiError } from '../common/client';
import { happyScribeProps } from '../common/props';

export const getMeetingSummaryAction = createAction({
  auth: happyScribeAuth,
  name: 'get_meeting_summary',
  displayName: 'Get Meeting Summary',
  description: 'Get the AI-written summary of a meeting the notetaker recorded',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads the AI-written summary of one notetaker recording, by its Transcription ID. Fails with a plain message when there is no summary: the file is not a notetaker recording, or the summary is not written yet (run it after the Meeting Summary Ready trigger). Uploaded files have no summary. Safe to repeat.',
    idempotent: true,
  },
  props: {
    organizationId: happyScribeProps.organization({ description: 'Only narrows the Transcription list below.' }),
    transcriptionId: happyScribeProps.transcription({ description: 'The meeting recording whose summary to get.' }),
  },
  async run({ auth, propsValue }) {
    const id = String(propsValue.transcriptionId).trim();
    const body = await happyScribeApi
      .call({
        apiKey: auth.secret_text,
        method: HttpMethod.GET,
        path: `/transcriptions/${encodeURIComponent(id)}/summary`,
      })
      .catch((error: unknown) => {
        if (error instanceof HappyScribeApiError && error.status === 404) {
          throw new Error(
            'HappyScribe has no summary for this transcription. Either it is not a meeting the notetaker recorded, the summary is not written yet (try again in a few minutes), or the Transcription ID is wrong.'
          );
        }
        throw error;
      });
    return { transcription_id: id, summary: happyScribeApi.isRecord(body) ? body['summary'] ?? null : null };
  },
});
