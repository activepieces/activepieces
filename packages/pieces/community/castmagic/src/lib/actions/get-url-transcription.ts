import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicRows } from '../common/rows';

export const getUrlTranscriptionAction = createAction({
  auth: castmagicAuth,
  name: 'get_url_transcription',
  displayName: 'Get URL Transcription',
  description: 'Get the status and text of a transcription started with Transcribe URL',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads a transcription started by Transcribe URL: its status (queued, processing, completed, error or canceled) and, once completed, the full text and one row per speaker turn. For the transcript of a recording use Get Transcript instead. Safe to repeat.',
    idempotent: true,
  },
  props: {
    transcriptId: Property.ShortText({
      displayName: 'Transcription ID',
      description: 'Map the ID from a Transcribe URL step.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await castmagicApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/transcripts/${encodeURIComponent(propsValue.transcriptId.trim())}`,
    });
    const transcript = castmagicApi.isRecord(body) ? body : {};
    if (transcript['id'] === undefined && transcript['errors'] !== undefined) {
      throw new Error('Castmagic could not find that transcription. Check the Transcription ID; it comes from a Transcribe URL step.');
    }
    const { rows, text } = castmagicRows.utterances(transcript['utterances']);
    return {
      id: transcript['id'] ?? null,
      status: transcript['status'] ?? null,
      audio_duration_minutes: transcript['audio_duration'] ?? null,
      error: transcript['error'] ?? null,
      text: rows.length === 0 ? null : text,
      utterances: rows,
    };
  },
});
