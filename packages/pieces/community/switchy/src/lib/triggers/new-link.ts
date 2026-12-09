import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import { AppConnectionValueForAuthProperty, createTrigger, StaticPropsValue, TriggerStrategy } from '@activepieces/pieces-framework';
import { switchyAuth } from '../auth';
import { switchyApi } from '../common/client';
import { switchyProps } from '../common/props';

const props = {
  domain: switchyProps.domain({ description: 'Only links created on this domain. Leave empty for every domain.', required: false }),
  folderId: switchyProps.folder({ description: 'Only links created in this folder. Leave empty for every folder.', advanced: false }),
};

const polling: Polling<AppConnectionValueForAuthProperty<typeof switchyAuth>, StaticPropsValue<typeof props>> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue }) => {
    const links = await switchyApi.findLinks({
      token: auth.secret_text,
      search: undefined,
      domain: switchyApi.text(propsValue.domain),
      folderId: switchyApi.integer(propsValue.folderId),
      limit: 100,
    });
    return links.flatMap((link) => {
      const created = Date.parse(String(link['created_date']));
      return Number.isNaN(created) ? [] : [{ epochMilliSeconds: created, data: link }];
    });
  },
};

export const newLinkTrigger = createTrigger({
  auth: switchyAuth,
  name: 'new_link',
  displayName: 'New Link',
  description: 'Triggers when a short link is created in your workspace',
  classification: 'READ',
  aiMetadata: {
    description:
      'Fires once for each short link created in the Switchy workspace after the flow was turned on, optionally only on one domain or in one folder. One payload is one link with its short URL, destination, slug and creation date. Checked by polling, so a link arrives a few minutes after it is created.',
  },
  props,
  sampleData: {
    short_url: 'https://go.example.com/spring-sale',
    domain: 'go.example.com',
    slug: 'spring-sale',
    uniq: 1234567,
    url: 'https://example.com/spring-sale',
    title: 'Spring sale',
    name: 'Spring sale newsletter link',
    description: 'Everything 20% off until Sunday',
    image: 'https://example.com/cover.jpg',
    note: 'For the newsletter',
    tags: 'sale, spring',
    folder_id: 10313,
    clicks: 0,
    created_date: '2026-12-08T10:00:00+00:00',
    masking: false,
    show_gdpr: false,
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
