import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { argorantAuth } from '../auth';
import { argorantRequest } from '../common/client';

export const revealPeopleAction = createAction({
  auth: argorantAuth,
  name: 'reveal_people',
  displayName: 'Reveal Contacts',
  description: 'Get names and checked work emails for up to 25 people from Find Contacts. Uses Argorant credits for new people.',
  props: {
    record_ids: Property.Array({
      displayName: 'Record IDs',
      description: 'Up to 25 record_id values from Find Contacts.',
      required: true,
    }),
    grade: Property.StaticDropdown({
      displayName: 'Email Quality',
      required: false,
      defaultValue: 'valid',
      options: {
        options: [
          { label: 'Confirmed addresses only', value: 'valid' },
          { label: 'Confirmed and catch-all', value: 'valid_plus_catchall' },
        ],
      },
    }),
  },
  async run(context) {
    const ids = (context.propsValue.record_ids ?? []).map((v) => String(v)).filter((v) => v.length > 0);
    if (ids.length === 0 || ids.length > 25) {
      throw new Error('Give between 1 and 25 record IDs.');
    }
    return argorantRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/people/reveal',
      body: { record_ids: ids, grade: context.propsValue.grade ?? 'valid' },
    });
  },
});
