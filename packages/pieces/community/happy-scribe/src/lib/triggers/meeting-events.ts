import { createTrigger, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeWebhooks } from '../common/webhooks';

export const happyScribeMeetingTriggers = events().map(eventTrigger);

function eventTrigger({ name, displayName, event, when, note, meeting }: MeetingEvent) {
  const sampleData = happyScribeWebhooks.flatEvent({
    id: 'evt_00000000000000000000000001',
    type: event,
    created_at: '2026-07-20T14:32:08Z',
    data: { object: meeting },
  });
  return createTrigger({
    auth: happyScribeAuth,
    name,
    classification: 'READ',
    displayName,
    description: `Triggers when ${when}`,
    aiMetadata: {
      description: `Fires once, within seconds, when ${when}. It covers every notetaker meeting of the organization, whether sent from a flow, by hand or from a connected calendar. ${note} HappyScribe has no API to register webhooks: an organization administrator adds the trigger address under Settings > Webhooks in HappyScribe and pastes the signing secret into the trigger.`,
    },
    type: TriggerStrategy.WEBHOOK,
    props: {
      instructions: Property.MarkDown({
        value: `**Connect this trigger in HappyScribe.** An organization administrator does this once:

1. In HappyScribe, open **Settings > Webhooks**.
2. Add an endpoint and name it, for example \`Activepieces: ${displayName}\`.
3. Paste this address as its URL:
\`\`\`text
{{webhookUrl}}
\`\`\`
4. Tick only the event **${event}**.
5. Save, then copy the **signing secret**. It starts with \`whsec_\` and HappyScribe shows it only once. Paste it into **Signing Secret** below.

When you delete this flow, delete the endpoint in HappyScribe too.`,
      }),
      signingSecret: Property.ShortText({
        displayName: 'Signing Secret',
        description:
          'The signing secret of the endpoint you added in HappyScribe. It starts with whsec_ and is shown only once, right after the endpoint is saved. Lost it? Delete the endpoint and add it again.',
        required: true,
      }),
    },
    sampleData,
    async onEnable(context) {
      if (!(happyScribeApi.text(context.propsValue.signingSecret) ?? '').startsWith('whsec_')) {
        throw new Error(
          'The Signing Secret should start with whsec_. Copy it from Settings > Webhooks in HappyScribe, right after saving the endpoint; it is not the API key.'
        );
      }
    },
    async onDisable(context) {
      await happyScribeWebhooks.forget({ store: context.store });
    },
    async run(context) {
      const received = await happyScribeWebhooks.receive({
        store: context.store,
        payload: context.payload,
        event,
        secret: context.propsValue.signingSecret,
      });
      return received === null ? [] : [received];
    },
    async test() {
      return [sampleData];
    },
  });
}

function events(): MeetingEvent[] {
  const queued = {
    id: 'mtg_00000000000000000000000001',
    object: 'meeting',
    meeting_url: 'https://zoom.us/j/123456789',
    join_at: '2026-07-20T14:00:00Z',
    status: 'in_call',
    language: 'en',
    participants: [{ email: 'carmen@example.com', name: 'Carmen' }],
    metadata: { partner_meeting_id: 'meeting-123' },
    transcription_id: null,
    transcript: null,
    summary: null,
    people: [],
    companies: [],
  };
  const transcribed = {
    ...queued,
    status: 'processing',
    transcription_id: '0000000000000000000000000000000000000001',
    transcript: [
      {
        data_start: 0.0,
        data_end: 3.4,
        speaker: 'Carmen',
        words: [
          { text: 'I', type: 'word', data_start: 0.0, data_end: 0.2, confidence: 0.99 },
          { text: 'will', type: 'word', data_start: 0.2, data_end: 0.5, confidence: 0.99 },
          { text: 'send', type: 'word', data_start: 0.5, data_end: 0.9, confidence: 0.99 },
          { text: 'the', type: 'word', data_start: 0.9, data_end: 1.1, confidence: 0.99 },
          { text: 'budget', type: 'word', data_start: 1.1, data_end: 1.7, confidence: 0.99 },
          { text: 'by', type: 'word', data_start: 1.7, data_end: 1.9, confidence: 0.99 },
          { text: 'Friday.', type: 'word', data_start: 1.9, data_end: 3.4, confidence: 0.98 },
        ],
      },
    ],
  };
  return [
    {
      name: 'meeting_recording_started',
      displayName: 'Meeting Recording Started',
      event: 'meeting.recording_started',
      when: 'the notetaker enters a call and starts recording',
      note: 'Transcript and summary are still empty.',
      meeting: queued,
    },
    {
      name: 'meeting_recording_completed',
      displayName: 'Meeting Recording Completed',
      event: 'meeting.recording_completed',
      when: 'the recording of a meeting is finished and ready to be transcribed',
      note: 'Transcript and summary are still empty; use Meeting Transcript Ready or Meeting Summary Ready for those.',
      meeting: { ...queued, status: 'processing' },
    },
    {
      name: 'meeting_transcript_ready',
      displayName: 'Meeting Transcript Ready',
      event: 'meeting.transcript_ready',
      when: 'the transcript of a meeting is ready',
      note: 'Transcript Text holds the whole transcript with speaker names; the summary comes later with Meeting Summary Ready.',
      meeting: transcribed,
    },
    {
      name: 'meeting_summary_ready',
      displayName: 'Meeting Summary Ready',
      event: 'meeting.summary_ready',
      when: 'the summary of a meeting has been written',
      note: 'Carries both the summary and the transcript, so it is the one to use for acting on a finished meeting.',
      meeting: { ...transcribed, status: 'completed', summary: 'Carmen agreed to send the budget by Friday.' },
    },
    {
      name: 'meeting_failed',
      displayName: 'Meeting Failed',
      event: 'meeting.failed',
      when: 'a meeting ends without a usable recording or transcript',
      note: 'Failure Reason says why: no_recording, invalid_meeting_url, bot_error or transcription_failed.',
      meeting: { ...queued, status: 'failed', reason: 'no_recording', provider_reason: null },
    },
    {
      name: 'meeting_cancelled',
      displayName: 'Meeting Cancelled',
      event: 'meeting.cancelled',
      when: 'a meeting is cancelled before it is completed',
      note: 'Transcript and summary stay empty.',
      meeting: { ...queued, status: 'cancelled' },
    },
  ];
}

type MeetingEvent = {
  name: string;
  displayName: string;
  event: string;
  when: string;
  note: string;
  meeting: Record<string, unknown>;
};
