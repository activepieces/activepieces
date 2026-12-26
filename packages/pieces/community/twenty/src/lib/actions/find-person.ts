import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { twentyAuth } from '../auth';
import { twentyApi } from '../common/api';
import { findPersonOutputSchema } from '../output-schemas';

export const findPersonAction = createAction({
  auth: twentyAuth,
  name: 'find_person',
  outputSchema: findPersonOutputSchema,
  classification: 'SEARCH',
  displayName: 'Find Person',
  description: 'Searches for person records in Twenty CRM.',
  audience: 'human',
  aiMetadata: { description: 'Looks up person records in Twenty CRM, optionally filtering by an exact-match email, first name, and/or last name. Use to resolve a person to their record ID before updating, or to check existence; leaving all filters empty returns all people. Idempotent: a read-only query with no side effects.', idempotent: true },
  props: {
    searchInfo: Property.MarkDown({
      value: 'Returns up to 60 people. Matches must be exact, including capital letters. Twenty saves emails in lowercase. Leave every field empty to get any 60.',
      variant: MarkdownVariant.INFO,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      placeholder: 'jane@example.com',
      required: false,
    }),
    firstName: Property.ShortText({
      displayName: 'First Name',
      placeholder: 'Jane',
      width: 'half',
      required: false,
    }),
    lastName: Property.ShortText({
      displayName: 'Last Name',
      placeholder: 'Doe',
      width: 'half',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search by',
      icon: 'filter',
      props: ['searchInfo', 'email', 'firstName', 'lastName'],
    },
  ],
  async run(context) {
    const { email, firstName, lastName } = context.propsValue;

    return await twentyApi.findPeople({
      auth: context.auth,
      email,
      firstName,
      lastName,
    });
  },
});
