import { createAction, Property } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const findMonitorsAction = createAction({
  auth: betterStackAuth,
  name: 'find_monitors',
  displayName: 'Find Monitors',
  description: 'List monitors, optionally by URL, name or status',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists Better Stack monitors as rows with their settings and status, optionally only those with an exact URL, an exact name, one status, or that are paused or not. Returns an empty list when nothing matches.',
    idempotent: true,
  },
  props: {
    url: Property.ShortText({
      displayName: 'URL',
      description: 'Only the monitor that checks exactly this address, for example https://example.com.',
      required: false,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'Only monitors with exactly this name.',
      required: false,
    }),
    status: betterStackProps.status({ description: 'Only monitors in this status. Leave empty for every status.' }),
    paused: betterStackProps.yesNo({
      displayName: 'Paused',
      description: 'Leave empty for both.',
      yes: 'Only paused monitors',
      no: 'Only monitors that are not paused',
    }),
    limit: betterStackProps.limit(),
  },
  async run({ auth, propsValue }) {
    return betterStackApi.list({
      token: auth.secret_text,
      path: betterStackApi.PATHS.monitors,
      query: betterStackApi.defined({
        url: betterStackApi.text(propsValue.url),
        pronounceable_name: betterStackApi.text(propsValue.name),
        status: betterStackApi.text(propsValue.status),
        paused: betterStackApi.text(propsValue.paused),
      }),
      limit: betterStackProps.limitOf(propsValue.limit),
    });
  },
});
