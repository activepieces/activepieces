import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeRows } from '../common/rows';

export const getMeetingAction = createAction({
  auth: happyScribeAuth,
  name: 'get_meeting',
  displayName: 'Get Meeting',
  description: 'Check a meeting the notetaker was sent to, and get its transcript and summary',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads one notetaker meeting by its Meeting ID (starts with mtg_): Status (queued, joining, in_call, processing, completed, failed or cancelled), the failure reason, the summary and the transcript, as joined text with speaker names and as one row per paragraph. Transcript and summary are empty until the meeting is completed. For a recording you only know by Transcription ID use Get Transcription or Get Meeting Summary. Safe to repeat.',
    idempotent: true,
  },
  props: {
    meetingId: Property.ShortText({
      displayName: 'Meeting ID',
      description: 'The Meeting ID from a Send Notetaker to Meeting step or a meeting trigger. It starts with mtg_.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await happyScribeApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/meetings/${encodeURIComponent(propsValue.meetingId.trim())}`,
    });
    return {
      ...happyScribeRows.meeting(body),
      paragraphs: happyScribeRows.paragraphs(happyScribeApi.isRecord(body) ? body['transcript'] : undefined),
    };
  },
});
