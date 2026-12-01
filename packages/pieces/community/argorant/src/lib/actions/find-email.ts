import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { argorantAuth } from '../auth';
import { argorantRequest } from '../common/client';

export const findEmailAction = createAction({
  auth: argorantAuth,
  name: 'find_email',
  displayName: 'Find Work Email',
  description: 'Find the work email of a person from their name and company domain.',
  props: {
    first_name: Property.ShortText({ displayName: 'First Name', required: false }),
    last_name: Property.ShortText({ displayName: 'Last Name', required: false }),
    name: Property.ShortText({ displayName: 'Full Name', description: 'Instead of first and last name.', required: false }),
    domain: Property.ShortText({
      displayName: 'Company Domain',
      description: 'e.g. acme.com. A website URL or an email at the company also works.',
      required: true,
    }),
  },
  async run(context) {
    const p = context.propsValue;
    if (!p.name && !(p.first_name && p.last_name)) {
      throw new Error('Give a full name, or a first and a last name.');
    }
    return argorantRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/email-finder/find',
      body: {
        domain: p.domain,
        ...(p.name ? { name: p.name } : { first_name: p.first_name, last_name: p.last_name }),
      },
    });
  },
});
