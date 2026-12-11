import {
  AppConnectionValueForAuthProperty,
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import {
  DedupeStrategy,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common';
import { pulsepostAuth } from '../common/auth';
import { pulsepostApi } from '../common/client';
import { pulsepostProps } from '../common/props';

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof pulsepostAuth>,
  { channel: string | undefined; state: string | undefined }
> = {
  strategy: DedupeStrategy.LAST_ITEM,
  items: async ({ auth, propsValue }) => {
    const now = Date.now();
    const posts = await pulsepostApi.listPosts({
      connection: { apiKey: auth.props.api_key, baseUrl: auth.props.base_url },
      startDate: new Date(now - 7 * DAY_MS).toISOString(),
      endDate: new Date(now + 365 * DAY_MS).toISOString(),
    });
    return posts
      .filter(
        (p) =>
          (!propsValue.channel || p.channel_id === propsValue.channel) &&
          (!propsValue.state || p.state === propsValue.state),
      )
      .sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
      .map((p) => ({ id: p.id, data: p }));
  },
};

export const newPost = createTrigger({
  auth: pulsepostAuth,
  name: 'new_post',
  classification: 'READ',
  displayName: 'New Post',
  description:
    'Triggers when a new post appears in PulsePost (draft, scheduled, published or failed)',
  aiMetadata: {
    description:
      'Fires when a new post is created in the PulsePost workspace, optionally only for one channel or one status. Emits the post id, content, publish date, status and channel.',
  },
  props: {
    channel: pulsepostProps.channelFilter,
    state: pulsepostProps.stateFilter,
  },
  sampleData: {
    id: 'cmexample0000000000000001',
    content: 'Hello from PulsePost',
    publish_date: '2026-12-30T19:00:00.000Z',
    state: 'QUEUE',
    release_url: null,
    group: '00000000-0000-4000-8000-000000000000',
    channel_id: 'cmexample0000000000000000',
    channel_name: 'PulsePost',
    channel_provider: 'bluesky',
  },
  type: TriggerStrategy.POLLING,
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

const DAY_MS = 24 * 60 * 60 * 1000;
