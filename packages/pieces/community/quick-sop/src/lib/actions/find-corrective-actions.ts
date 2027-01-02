import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { Page, quickSopClient } from '../common/client';
import { quickSopProps } from '../common/props';

export const findCorrectiveActionsAction = createAction({
  auth: quickSopAuth,
  name: 'find_corrective_actions',
  displayName: 'Find Corrective Actions',
  description: 'Lists corrective actions, newest first.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description: 'List corrective actions (problems reported and how they were fixed): open (default), done or all.',
    idempotent: true,
  },
  props: {
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      defaultValue: 'open',
      options: {
        options: [
          { label: 'Open', value: 'open' },
          { label: 'Done', value: 'done' },
          { label: 'All', value: 'all' },
        ],
      },
    }),
    limit: quickSopProps.limit(),
  },
  async run({ auth, propsValue }) {
    const page = await quickSopClient.request<Page<Record<string, unknown>>>({
      auth,
      method: HttpMethod.GET,
      path: '/v1/actions',
      query: { status: propsValue.status, limit: propsValue.limit },
    });
    return page.data;
  },
});
