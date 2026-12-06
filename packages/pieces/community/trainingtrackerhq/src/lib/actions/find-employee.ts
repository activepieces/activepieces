import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { trainingtrackerhqAuth } from '../auth';
import { TthqEmployee, tthqRequest } from '../common/client';

export const findEmployeeAction = createAction({
  auth: trainingtrackerhqAuth,
  name: 'find_employee',
  classification: 'SEARCH',
  displayName: 'Find Employee',
  description: 'Find employees in your TrainingTrackerHQ workspace by exact email or active status.',
  audience: 'both',
  aiMetadata: {
    description:
      'Finds employees in TrainingTrackerHQ using optional exact case-insensitive email match and active status filter. Returns matching employee objects.',
    idempotent: true,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Exact employee email address to match (case-insensitive).',
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Filter employees by active status.',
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
      defaultValue: 50,
    }),
  },
  async run(context) {
    const queryParams: QueryParams = {
      limit: String(context.propsValue.limit ?? 50),
    };
    const status = context.propsValue.status ?? 'active';
    if (status === 'active') {
      queryParams['active'] = 'true';
    } else if (status === 'inactive') {
      queryParams['active'] = 'false';
    }
    if (context.propsValue.email) {
      queryParams['email'] = context.propsValue.email;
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
