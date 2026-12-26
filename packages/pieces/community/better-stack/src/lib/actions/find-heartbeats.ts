import { createAction, Property } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const findHeartbeatsAction = createAction({
  auth: betterStackAuth,
  name: 'find_heartbeats',
  displayName: 'Find Heartbeats',
  description: 'List heartbeats, optionally by name or status',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists Better Stack heartbeats as rows with their URL, period, grace time and status, optionally only those whose name contains a text or that are in one status. Returns an empty list when nothing matches.',
    idempotent: true,
  },
  props: {
    name: Property.ShortText({
      displayName: 'Name Contains',
      description: 'Only heartbeats whose name contains this text. Upper and lower case do not matter.',
      required: false,
    }),
    status: betterStackProps.status({ description: 'Only heartbeats in this status. Leave empty for every status.' }),
    limit: betterStackProps.limit(),
  },
  async run({ auth, propsValue }) {
    return betterStackApi.list({
      token: auth.secret_text,
      path: betterStackApi.PATHS.heartbeats,
      query: betterStackApi.defined({
        name: betterStackApi.text(propsValue.name),
        status: betterStackApi.text(propsValue.status),
      }),
      limit: betterStackProps.limitOf(propsValue.limit),
    });
  },
});
