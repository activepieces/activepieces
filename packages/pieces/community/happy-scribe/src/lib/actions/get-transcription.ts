import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';
import { happyScribeRows } from '../common/rows';

export const getTranscriptionAction = createAction({
  auth: happyScribeAuth,
  name: 'get_transcription',
  displayName: 'Get Transcription',
  description: 'Get the details and state of one transcription',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads one transcription: name, State (finished when "automatic_done"), language, length, folder, tags, sharing link, media links and, for notetaker recordings, the meeting details. It does not return the transcript text; use Export Transcription for that. Media links expire quickly, so read them fresh. Safe to repeat.',
    idempotent: true,
  },
  props: {
    organizationId: happyScribeProps.organization({ description: 'Only narrows the Transcription list below.' }),
    transcriptionId: happyScribeProps.transcription({ description: 'The transcription to read.' }),
  },
  async run({ auth, propsValue }) {
    const body = await happyScribeApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/transcriptions/${encodeURIComponent(String(propsValue.transcriptionId).trim())}`,
    });
    return happyScribeRows.transcription(body);
  },
});
