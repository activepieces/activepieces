import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';
import { happyScribeRows } from '../common/rows';

const FREQUENCIES = ['5s', '10s', '15s', '20s', '30s', '60s'];

export const exportTranscriptionAction = createAction({
  auth: happyScribeAuth,
  name: 'export_transcription',
  displayName: 'Export Transcription',
  description: 'Get the text of a transcription, or its subtitles, as text or as a file',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Makes an export of one or more finished transcriptions (State "automatic_done") and, by default, waits up to 2 minutes for it. This is the way to read the transcript text: for one transcription in a text format (txt, srt, vtt, json, html, csv and the editing formats) the text comes back in Content; Word, PDF, Excel, EBU-STL and exports of several transcriptions come back as a file; mp3 and mp4 return only a short-lived Download Link. When it is not ready in time it returns Timed Out true with the export ID for Get Export. Each call makes a new export.',
    idempotent: false,
  },
  props: {
    organizationId: happyScribeProps.organization({ description: 'Only narrows the Transcriptions list below.' }),
    transcriptionIds: happyScribeProps.transcriptions({
      description: 'The transcriptions to export. They must be finished. Source audio and video take one transcription at a time.',
    }),
    format: happyScribeProps.exportFormat(),
    showTimestamps: Property.Checkbox({
      displayName: 'Include Timestamps',
      description: 'Adds the time of each paragraph. Works for text, Word and PDF.',
      required: false,
      defaultValue: false,
    }),
    showSpeakers: Property.Checkbox({
      displayName: 'Include Speaker Names',
      description: 'Adds who is speaking to each paragraph. Works for text, Word and PDF.',
      required: false,
      defaultValue: false,
    }),
    wait: Property.Checkbox({
      displayName: 'Wait for the File',
      description: 'Waits up to 2 minutes for the export and returns its text or file. Turn off to continue at once and fetch it later with Get Export.',
      required: false,
      defaultValue: true,
    }),
    timestampsFrequency: Property.StaticDropdown({
      displayName: 'Inline Timecodes Every',
      description: 'Puts a timecode inside the text at this interval. Leave empty for none.',
      advanced: true,
      required: false,
      options: { options: FREQUENCIES.map((value) => ({ label: `${value.slice(0, -1)} seconds`, value })) },
    }),
    showComments: Property.Checkbox({
      displayName: 'Include Comments',
      description: 'Adds the comments written in the editor. Works for text, Word and PDF.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
    showHighlights: Property.Checkbox({
      displayName: 'Include Highlights',
      description: 'Marks the highlighted passages. Works for Word and PDF.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
    showHighlightsOnly: Property.Checkbox({
      displayName: 'Only Highlights',
      description: 'Exports only the highlighted passages. Works for Word and PDF.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue, files }) {
    const apiKey = auth.secret_text;
    const ids = happyScribeApi.strings(propsValue.transcriptionIds);
    const format = propsValue.format;
    const isMedia = MEDIA_FORMATS.includes(format);
    if (ids.length === 0) {
      throw new Error('Choose at least one transcription to export.');
    }
    if (isMedia && ids.length > 1) {
      throw new Error('HappyScribe exports the source audio or video of one transcription at a time. Choose a single transcription, or put this step in a loop.');
    }
    const frequency = happyScribeApi.text(propsValue.timestampsFrequency);
    const created = await happyScribeApi.call({
      apiKey,
      method: HttpMethod.POST,
      path: '/exports',
      body: {
        export: {
          format,
          transcription_ids: ids,
          ...(propsValue.showTimestamps === true ? { show_timestamps: true } : {}),
          ...(frequency === undefined ? {} : { timestamps_frequency: frequency }),
          ...(propsValue.showSpeakers === true ? { show_speakers: true } : {}),
          ...(propsValue.showComments === true ? { show_comments: true } : {}),
          ...(propsValue.showHighlights === true ? { show_highlights: true } : {}),
          ...(propsValue.showHighlightsOnly === true ? { show_highlights_only: true } : {}),
        },
      },
    });
    const started = happyScribeRows.exported(created);
    const exportId = happyScribeApi.text(started['id']);
    const pending = !FINISHED.includes(String(started['state']));
    if (exportId === undefined || (pending && propsValue.wait === false)) {
      return { ...started, content: null, file: null, timed_out: false, note: 'HappyScribe is still making the export. Use Get Export with this ID to get the download link.' };
    }
    const { value: latest, timedOut } = pending
      ? await happyScribeApi.waitUntil({
          read: async () =>
            happyScribeRows.exported(await happyScribeApi.call({ apiKey, method: HttpMethod.GET, path: `/exports/${encodeURIComponent(exportId)}` })),
          isDone: (row) => FINISHED.includes(String(row['state'])),
        })
      : { value: started, timedOut: false };
    if (timedOut) {
      return {
        ...latest,
        content: null,
        file: null,
        timed_out: true,
        note: 'HappyScribe was still making the export after 2 minutes. Use Get Export with this ID to get the download link later.',
      };
    }
    if (latest['state'] !== 'ready') {
      throw new Error(`HappyScribe could not make the export (state: ${String(latest['state'])}). Check that the transcription is finished, then run the step again.`);
    }
    const link = happyScribeApi.text(latest['download_link']);
    if (link === undefined || isMedia || propsValue.wait === false) {
      return {
        ...latest,
        content: null,
        file: null,
        timed_out: false,
        note: isMedia ? 'The Download Link of source audio and video expires soon. Fetch it in the next step.' : null,
      };
    }
    const data = await happyScribeApi.download({ url: link });
    const single = ids.length === 1;
    const asText = single && !BINARY_FORMATS.includes(format) && data.length <= MAX_CONTENT_BYTES;
    const extension = /\.([A-Za-z0-9]{2,6})$/.exec(link.split('?')[0].split('/').at(-1) ?? '')?.[1] ?? (single ? EXTENSIONS[format] ?? format : 'zip');
    return {
      ...latest,
      content: asText ? data.toString('utf8') : null,
      file: asText ? null : await files.write({ fileName: `happyscribe-export-${exportId}.${extension}`, data }),
      timed_out: false,
      note: null,
    };
  },
});

const FINISHED = ['ready', 'failed', 'expired'];
const MEDIA_FORMATS = ['mp3', 'mp4'];
const BINARY_FORMATS = ['docx', 'pdf', 'xlsx', 'stl'];
const MAX_CONTENT_BYTES = 1000000;
const EXTENSIONS: Record<string, string | undefined> = {
  avid: 'txt',
  avid_script: 'txt',
  avid_ds_subtitles: 'txt',
  avid_edl: 'edl',
  facebook_srt: 'srt',
  premiere: 'xml',
  maxqda: 'txt',
  fcp: 'fcpxml',
};
