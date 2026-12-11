import { DedupeStrategy, HttpMethod, Polling, pollingHelper } from '@activepieces/pieces-common';
import { AppConnectionValueForAuthProperty, createTrigger, StaticPropsValue, TriggerStrategy } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicProps } from '../common/props';
import { castmagicRows } from '../common/rows';

const props = {
  spaceId: castmagicProps.space({ description: 'Only trigger for recordings of this space. Leave empty for every space you belong to.' }),
};

const polling: Polling<AppConnectionValueForAuthProperty<typeof castmagicAuth>, StaticPropsValue<typeof props>> = {
  strategy: DedupeStrategy.LAST_ITEM,
  items: async ({ auth, propsValue }) => {
    const body = await castmagicApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: '/recordings',
      query: { limit: String(PAGE_SIZE), space_id: castmagicApi.text(propsValue.spaceId) },
    });
    return castmagicApi
      .records(castmagicRows.unwrap({ body, key: 'recordings' }))
      .map(castmagicRows.recording)
      .map((recording) => ({ id: recording['id'], data: recording }));
  },
};

export const newRecordingTrigger = createTrigger({
  auth: castmagicAuth,
  name: 'new_recording',
  classification: 'READ',
  displayName: 'New Recording',
  description: 'Triggers when a recording is added to Castmagic, by upload, import or podcast feed',
  aiMetadata: {
    description:
      'Fires for each recording added to a space, checked every few minutes. The recording is new, so its transcript is usually not finished yet; to act on the finished transcript use Transcript Completed (Team plan or higher) or check Transcript Status with Get Recording. Works on every plan with API access.',
  },
  type: TriggerStrategy.POLLING,
  props,
  sampleData: castmagicRows.recording({
    id: 'e1f2a3b4-0000-0000-0000-000000000002',
    title: 'Episode 12 — Pricing',
    space: { id: 'a1b2c3d4-0000-0000-0000-000000000001', name: 'Acme Podcast' },
    created_at: '2026-08-21T22:00:00Z',
    published_at: null,
    language: 'en',
    transcript_status: 'queued',
    has_transcript: false,
    duration_minutes: null,
    number: 12,
  }),
  async test(context) {
    return pollingHelper.test(polling, context);
  },
  async onEnable(context) {
    await pollingHelper.onEnable(polling, context);
  },
  async onDisable(context) {
    await pollingHelper.onDisable(polling, context);
  },
  async run(context) {
    return pollingHelper.poll(polling, context);
  },
});

const PAGE_SIZE = 100;
