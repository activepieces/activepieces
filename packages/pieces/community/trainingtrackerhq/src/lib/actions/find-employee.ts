import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { trainingtrackerhqAuth } from '../auth';
import { TthqEmployee, tthqRequest } from '../common/client';

export const findEmployeeAction = createAction({
  auth: trainingtrackerhqAuth,
  name: 'find_employee',
  classification: 'SEARCH',
  displayName: 'Find Employee',
  description: 'Search employees in your TrainingTrackerHQ workspace by email, name, or status.',
  audience: 'both',
  aiMetadata: {
    description:
      'Searches employees in TrainingTrackerHQ using optional email exact match, free-text query, or status filter. Returns matching employee objects.',
    idempotent: true,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Exact employee email address to match.',
      required: false,
    }),
    query: Property.ShortText({
      displayName: 'Search Query',
      description: 'Name, email, or employee number search string.',
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Filter employees by status.',
      required: false,
      defaultValue: 'active',
      options: {
        options: [
          { label: 'Active', value: 'active' },
          { label: 'Inactive', value: 'inactive' },
          { label: 'All', value: 'all' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of employees to return (1 to 100).',
      required: false,
      defaultValue: 25,
    }),
  },
  async run(context) {
    const queryParams: QueryParams = {
      status: context.propsValue.status ?? 'active',
      limit: String(context.propsValue.limit ?? 25),
    };
    if (context.propsValue.email) {
      queryParams['email'] = context.propsValue.email;
    }
    if (context.propsValue.query) {
      queryParams['query'] = context.propsValue.query;
    }

    const res = await tthqRequest<{ data: TthqEmployee[] }>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/people',
      queryParams,
    });
    return res.data;
  },
});
