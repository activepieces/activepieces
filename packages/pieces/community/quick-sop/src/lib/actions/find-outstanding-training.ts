import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { Page, quickSopClient } from '../common/client';
import { quickSopProps } from '../common/props';

export const findOutstandingTrainingAction = createAction({
  auth: quickSopAuth,
  name: 'find_training',
  displayName: 'Find Outstanding Training',
  description: 'Lists who still has to read and sign which SOPs, and who is overdue.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'List read-and-sign training across the workspace by status: outstanding (default), overdue only, done or all.',
    idempotent: true,
  },
  props: {
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      defaultValue: 'outstanding',
      options: {
        options: [
          { label: 'Outstanding (to do, overdue or due again)', value: 'outstanding' },
          { label: 'Overdue only', value: 'overdue' },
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
      path: '/v1/training',
      query: { status: propsValue.status, limit: propsValue.limit },
    });
    return page.data;
  },
});
