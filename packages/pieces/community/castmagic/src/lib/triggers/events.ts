import { HttpMethod } from '@activepieces/pieces-common';
import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicProps } from '../common/props';
import { castmagicRows } from '../common/rows';
import { castmagicWebhooks } from '../common/webhooks';

export const castmagicEventTriggers = events().map(eventTrigger);

function eventTrigger({ name, displayName, event, when, note, data, recent }: CastmagicEvent) {
  const sampleData = castmagicWebhooks.flatEvent({
    id: 'b7d3a1c2-5e4f-4a6b-8c7d-9e0f1a2b3c4d',
    event,
    created_at: '2026-08-21T22:00:00Z',
    data,
  });
  return createTrigger({
    auth: castmagicAuth,
    name,
    classification: 'READ',
    displayName,
    description: `Triggers when ${when}`,
    aiMetadata: {
      description: `Fires once, within seconds, when ${when}. ${note} Castmagic sends it as a signed webhook, which needs the Team plan or higher; on a smaller plan use New Recording instead.`,
    },
    type: TriggerStrategy.WEBHOOK,
    props: {
      spaceId: castmagicProps.space({ description: 'Only trigger for this space. Leave empty for every space you belong to.' }),
    },
    sampleData,
    async onEnable(context) {
      await castmagicWebhooks.enable({
        apiKey: context.auth.secret_text,
        store: context.store,
        webhookUrl: context.webhookUrl,
        event,
      });
    },
    async onDisable(context) {
      await castmagicWebhooks.disable({ apiKey: context.auth.secret_text, store: context.store });
    },
    async run(context) {
      const received = await castmagicWebhooks.receive({
        store: context.store,
        payload: context.payload,
        event,
        spaceId: castmagicApi.text(context.propsValue.spaceId),
      });
      return received === null ? [] : [received];
    },
    async test(context) {
      const rows = await recent({ apiKey: context.auth.secret_text, spaceId: castmagicApi.text(context.propsValue.spaceId), event });
      return rows.length === 0 ? [sampleData] : rows;
    },
  });
}

function events(): CastmagicEvent[] {
  return [
    {
      name: 'transcript_completed',
      displayName: 'Transcript Completed',
      event: 'transcript.completed',
      when: 'the transcript of a recording is finished',
      note: 'Give Recording ID to Get Transcript to read it.',
      data: {
        transcript_id: 'c4b1e2d3-0000-0000-0000-000000000003',
        recording_id: 'e1f2a3b4-0000-0000-0000-000000000002',
        space_id: 'a1b2c3d4-0000-0000-0000-000000000001',
        duration_minutes: 42,
      },
      recent: recentTranscripts,
    },
    {
      name: 'output_completed',
      displayName: 'Output Completed',
      event: 'output.completed',
      when: 'Castmagic finishes writing a piece of content for a recording',
      note: 'Fires for every prompt that runs, automatic ones included. Give Output ID to Get Output to read the text.',
      data: {
        output_id: 'd5c6b7a8-0000-0000-0000-000000000004',
        output_type: 'dynamic',
        recording_id: 'e1f2a3b4-0000-0000-0000-000000000002',
        space_id: 'a1b2c3d4-0000-0000-0000-000000000001',
        prompt_id: 'f9e8d7c6-0000-0000-0000-000000000005',
        prompt_name: 'LinkedIn post',
      },
      recent: recentOutputs,
    },
  ];
}

async function recentTranscripts({ apiKey, spaceId, event }: RecentParams): Promise<Record<string, unknown>[]> {
  const recordings = await transcribedRecordings({ apiKey, spaceId });
  return recordings.map((recording) => ({
    event_id: null,
    event,
    created_at: recording['created_at'],
    transcript_id: null,
    recording_id: recording['id'],
    space_id: recording['space_id'],
    duration_minutes: recording['duration_minutes'],
  }));
}

async function recentOutputs({ apiKey, spaceId, event }: RecentParams): Promise<Record<string, unknown>[]> {
  const recording = (await transcribedRecordings({ apiKey, spaceId })).at(0);
  const recordingId = castmagicApi.text(recording?.['id']);
  if (recording === undefined || recordingId === undefined) {
    return [];
  }
  const body = await castmagicApi.call({
    apiKey,
    method: HttpMethod.GET,
    path: `/recordings/${encodeURIComponent(recordingId)}/outputs`,
  });
  return castmagicApi
    .records(castmagicRows.unwrap({ body, key: 'outputs' }))
    .filter((output) => output['status'] === 'completed')
    .slice(0, TEST_ITEMS)
    .map((output) => ({
      event_id: null,
      event,
      created_at: output['created_at'] ?? null,
      output_id: output['id'] ?? null,
      output_type: output['type'] ?? null,
      recording_id: recordingId,
      space_id: recording['space_id'],
      prompt_id: null,
      prompt_name: null,
    }));
}

async function transcribedRecordings({ apiKey, spaceId }: { apiKey: string; spaceId: string | undefined }): Promise<Record<string, unknown>[]> {
  const body = await castmagicApi.call({
    apiKey,
    method: HttpMethod.GET,
    path: '/recordings',
    query: { limit: String(TEST_ITEMS), space_id: spaceId },
  });
  return castmagicApi
    .records(castmagicRows.unwrap({ body, key: 'recordings' }))
    .filter((recording) => recording['has_transcript'] === true)
    .map(castmagicRows.recording);
}

const TEST_ITEMS = 5;

type RecentParams = { apiKey: string; spaceId: string | undefined; event: string };

type CastmagicEvent = {
  name: string;
  displayName: string;
  event: string;
  when: string;
  note: string;
  data: Record<string, unknown>;
  recent: (params: RecentParams) => Promise<Record<string, unknown>[]>;
};
