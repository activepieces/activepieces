import { createAction, Property } from '@activepieces/pieces-framework';
import { flowluAuth } from '../../auth';
import { makeClient } from '../../common';
import { flowluFind, flowluInput, flowluSharedProps } from '../../common/utils';
import { projectListOutputSchema } from '../../output-schemas';

export const findProjectsAction = createAction({
  auth: flowluAuth,
  name: 'flowlu_find_projects',
  classification: 'SEARCH',
  displayName: 'Find Projects',
  description: 'Searches projects.',
  audience: 'both',
  aiMetadata: {
    description:
      'Searches Flowlu projects by text and optional filters for manager and customer organization, skipping archived projects unless include_archived is set, and returns one page with has_more for paging. Use to find a project ID before reading or updating it or adding tasks to it. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    search: flowluSharedProps.search(
      'Matches names and other text fields. Empty lists all.'
    ),
    manager_id: Property.ShortText({
      displayName: 'Manager User ID',
      description: 'Numeric user ID, from List Users.',
      required: false,
    }),
    customer_id: Property.ShortText({
      displayName: 'Customer Organization ID',
      description: 'Numeric organization ID, from Find CRM Accounts.',
      required: false,
    }),
    include_archived: Property.Checkbox({
      displayName: 'Include Archived',
      description: 'Also return archived projects.',
      required: false,
      defaultValue: false,
    }),
    order: flowluSharedProps.order(),
    page: flowluSharedProps.page(),
    limit: flowluSharedProps.limit(),
  },
  propertyGroups: [
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['search', 'manager_id', 'customer_id', 'include_archived'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['limit'],
    },
  ],
  outputSchema: projectListOutputSchema,
  async run(context) {
    const props = context.propsValue;
    return flowluFind.run({
      client: makeClient(context.auth),
      module: 'st',
      entity: 'projects',
      props,
      filters: {
        'filter[manager_id]': flowluInput.optionalId({
          value: props.manager_id,
          name: 'Manager User ID',
        }),
        'filter[customer_id]': flowluInput.optionalId({
          value: props.customer_id,
          name: 'Customer Organization ID',
        }),
        'filter[is_archive]': props.include_archived ? undefined : 0,
      },
    });
  },
});
