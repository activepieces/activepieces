import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const getCurrentVisitors = createAction({
  name: 'get_current_visitors',
  displayName: 'Get Current Visitors',
  description: 'Get the number of people on a site right now, and optionally the top pages and referrers.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Get how many visitors are on a Fathom Analytics site right now, by site ID. With detailed on, also returns the top pages and referrers (up to 150 each) with their visitor counts. Read-only and safe to repeat; the numbers change from moment to moment.',
    idempotent: true,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.currentVisitors,
  props: {
    site_id: fathomProps.site(),
    detailed: Property.Checkbox({
      displayName: 'Include Pages and Referrers',
      description: 'Also return the top pages and referrers.',
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue }) {
    return fathomClient.request<Record<string, unknown>>({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: ['current_visitors'],
      query: {
        site_id: fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' }),
        detailed: propsValue.detailed ? 'true' : 'false',
      },
      operation: 'get current visitors',
    });
  },
});
