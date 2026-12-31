import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const getList = createAction({
  auth: villageAuth,
  name: 'get_list',
  classification: 'READ',
  displayName: 'Get a List',
  description:
    'Get a list and one page of its items. People lists you own are sorted by connection strength.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetch a single list by ID along with its items, paginated via an opaque cursor. Read-only and idempotent. Use this to read members of one known list (and to obtain item IDs for removal); use List all lists to discover list IDs first.',
    idempotent: true,
  },
  outputSchema: villageSchemas.getList,
  propertyGroups: [
    {
      key: 'list',
      display: 'section',
      label: 'List',
      icon: 'inbox',
      props: ['id'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['limit'],
    },
  ],
  props: {
    id: Property.ShortText({
      displayName: 'List ID',
      description: 'Copy it from the output of List All Lists or Create a List.',
      required: true,
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      description: "Next-page cursor from the previous run's output.",
      placeholder: 'Leave empty for the first page',
      advanced: true,
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Results per page, up to 100.',
      required: false,
      defaultValue: 20,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),
  },
  async run(context) {
    const { id, cursor, limit } = context.propsValue;

    const queryParams: Record<string, string> = {};
    if (cursor) queryParams['cursor'] = cursor;
    if (limit !== undefined && limit !== null) queryParams['limit'] = String(limit);

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.GET,
      path: `/v2/lists/${encodeURIComponent(id)}`,
      queryParams,
    });
    return response;
  },
});
