import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi, CastmagicApiError } from '../common/client';
import { castmagicProps } from '../common/props';

export const getTranscriptAction = createAction({
  auth: castmagicAuth,
  name: 'get_transcript',
  displayName: 'Get Transcript',
  description: 'Get the transcript of a recording as text, subtitles, a table or a document',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads the finished transcript of one recording. Plain text, VTT, SRT and CSV come back in Text; "Speaker turns" returns rows with speaker and times in milliseconds plus the joined text, but a whole recording can be one single row, so for speaker-by-speaker text with times prefer SRT, VTT or CSV; PDF and Word come back as a file. Fails while the transcript is still being made, so run it after the Transcript Completed trigger or once Get Recording shows Transcript Status "completed". Safe to repeat.',
    idempotent: true,
  },
  props: {
    spaceId: castmagicProps.space({ description: 'Only narrows the Recording list below. Leave empty to list recordings of every space.' }),
    recordingId: castmagicProps.recording({ description: 'The recording whose transcript to get. Its transcript must be finished.' }),
    format: Property.StaticDropdown({
      displayName: 'Format',
      description:
        'How the transcript comes back. Speaker turns can return a whole recording as one single turn; for speaker-by-speaker text with times, SRT, VTT or CSV are the better choice.',
      required: true,
      defaultValue: 'txt',
      options: {
        options: [
          { label: 'Plain text', value: 'txt' },
          { label: 'Speaker turns (rows)', value: 'json' },
          { label: 'Subtitles (SRT)', value: 'srt' },
          { label: 'Subtitles (VTT)', value: 'vtt' },
          { label: 'Table (CSV)', value: 'csv' },
          { label: 'PDF file', value: 'pdf' },
          { label: 'Word file (DOCX)', value: 'docx' },
        ],
      },
    }),
  },
  async run({ auth, propsValue, files }) {
    const recordingId = String(propsValue.recordingId).trim();
    const format = propsValue.format;
    if (!FORMATS.includes(format)) {
      throw new Error(`Castmagic has no transcript format "${format}". Choose one of: ${FORMATS.join(', ')}.`);
    }
    const isFile = FILE_FORMATS.includes(format);
    const body = await castmagicApi
      .call({
        apiKey: auth.secret_text,
        method: HttpMethod.GET,
        path: `/recordings/${encodeURIComponent(recordingId)}/transcript`,
        query: { format },
        responseType: isFile ? 'arraybuffer' : format === 'json' ? 'json' : 'text',
      })
      .catch((error: unknown) => {
        if (error instanceof CastmagicApiError && error.status === 402 && /unlock/i.test(error.message)) {
          throw new Error(
            `${error.message} Open the recording in Castmagic and unlock the transcript, or call POST /recordings/${recordingId}/transcript/unlock with a Custom API Call step.`
          );
        }
        throw error;
      });
    const transcript = castmagicApi.isRecord(body) ? body : {};
    const rows = castmagicApi.records(transcript['utterances']).map((item) => ({
      id: item['id'] ?? null,
      speaker: item['speaker'] ?? null,
      start_ms: item['start'] ?? null,
      end_ms: item['end'] ?? null,
      text: item['text'] ?? null,
      exclude: item['exclude'] ?? null,
    }));
    return {
      recording_id: recordingId,
      format,
      text: format === 'json' ? rows.flatMap((row) => castmagicApi.text(row.text) ?? []).join('\n') : typeof body === 'string' ? body : null,
      file: isFile && Buffer.isBuffer(body) ? await files.write({ fileName: `transcript-${recordingId}.${format}`, data: body }) : null,
      transcript_id: transcript['id'] ?? null,
      status: transcript['status'] ?? null,
      duration_minutes: transcript['duration_minutes'] ?? null,
      language: transcript['language'] ?? null,
      utterances: rows,
    };
  },
});

const FORMATS = ['txt', 'json', 'srt', 'vtt', 'csv', 'pdf', 'docx'];
const FILE_FORMATS = ['pdf', 'docx'];
