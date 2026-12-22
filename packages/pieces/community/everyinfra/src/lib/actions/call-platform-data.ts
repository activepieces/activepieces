import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { everyinfraAuth } from '../auth';
import { EVERYINFRA_API_BASE_URL, everyinfraRequest } from '../common/client';

export const callPlatformData = createAction({
  auth: everyinfraAuth,
  name: 'call_platform_data',
  displayName: 'Call Platform Data API',
  description: 'Fetch structured public data from any of 145 platforms (1,232 APIs) behind one EveryInfra API key.',
  props: {
    platform: Property.Dropdown({
      displayName: 'Platform',
      description: 'Target platform ID from EveryInfra live catalog (e.g. xiaohongshu, pinduoduo, tiktok, youtube, amazon).',
      required: true,
      refreshers: [],
      options: async () => {
        const res = await httpClient.sendRequest<{ platforms?: string[] }>({
          method: HttpMethod.GET,
          url: `${EVERYINFRA_API_BASE_URL}/api/v1/social/catalog`,
        });
        const platforms = res.body?.platforms ?? [];
        return {
          disabled: false,
          options: platforms.map((p) => ({ label: p, value: p })),
        };
      },
    }),
    action: Property.ShortText({
      displayName: 'Action',
      description: 'Capability action ID (e.g. search, comments_batch, shop_products, reviews, transcript).',
      required: true,
    }),
    params: Property.Json({
      displayName: 'Parameters (JSON)',
      description: 'Parameters required by the capability (e.g. {"keyword": "coffee maker"}).',
      required: false,
      defaultValue: {},
    }),
  },
  async run(context) {
    return everyinfraRequest({
      apiKey: context.auth,
      method: HttpMethod.POST,
      path: '/api/v1/social',
      body: {
        platform: context.propsValue.platform,
        action: context.propsValue.action,
        params: (context.propsValue.params as Record<string, unknown>) ?? {},
      },
    });
  },
});
