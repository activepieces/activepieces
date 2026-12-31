import { createAction, Property } from '@activepieces/pieces-framework';
import { folkAuth } from '../common/auth';
import { folkClient } from '../common/client';
import { folkFields } from '../common/fields';
import { folkOutputSchemas } from '../output-schemas';

export const findPerson = createAction({
  auth: folkAuth,
  name: 'findPerson',
  classification: 'SEARCH',
  displayName: 'List People',
  description: 'Retrieve a page of people in your Folk workspace, optionally filtered by name or email.',
  audience: 'human',
  outputSchema: folkOutputSchemas.legacyListPeople,
  aiMetadata: {
    description:
      'Lists one cursor-paginated page of Folk people, optionally filtered by name and email (contains-match) combined with AND or OR. Pass Next Cursor to get the following page. Read-only and idempotent.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'filters',
      label: 'Filters',
      icon: 'filter',
      display: 'section',
      props: ['nameFilter', 'emailFilter', 'combinator'],
    },
    {
      key: 'results',
      label: 'Results',
      icon: 'sliders',
      display: 'section',
      props: ['limit'],
    },
  ],
  props: {
    nameFilter: Property.ShortText({
      displayName: 'Name Contains',
      required: false,
      placeholder: 'e.g. Ada',
    }),
    emailFilter: Property.ShortText({
      displayName: 'Email Contains',
      required: false,
      placeholder: 'e.g. @example.com',
    }),
    combinator: Property.StaticDropdown({
      displayName: 'Match',
      description: 'Only used when both a name and an email are set.',
      required: false,
      defaultValue: 'and',
      options: {
        options: [
          { label: 'Both filters', value: 'and' },
          { label: 'Either filter', value: 'or' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'People to return per page, from 1 to 100.',
      required: false,
      defaultValue: 20,
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      description: 'Next Cursor from the previous result. Empty for the first page.',
      required: false,
      advanced: true,
    }),
  },
  async run(context) {
    const name = folkFields.textValue({ value: context.propsValue.nameFilter });
    const email = folkFields.textValue({ value: context.propsValue.emailFilter });
    const query: Record<string, string> = {
      ...(name ? { 'filter[fullName][like]': name } : {}),
      ...(email ? { 'filter[emails][like]': email } : {}),
      ...(name && email ? { combinator: context.propsValue.combinator === 'or' ? 'or' : 'and' } : {}),
    };
    const page = await folkClient.listPage<Record<string, unknown>>({
      auth: context.auth,
      path: '/v1/people',
      query,
      limit: folkFields.limitValue({ value: context.propsValue.limit }),
      cursor: folkFields.cursorValue({ value: context.propsValue.cursor }),
    });
    return {
      data: { items: page.items, pagination: page.nextLink ? { nextLink: page.nextLink } : {} },
      hasMore: page.hasMore,
      nextCursor: page.nextCursor,
      success: true,
    };
  },
});
