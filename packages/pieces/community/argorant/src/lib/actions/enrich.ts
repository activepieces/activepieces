import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { argorantAuth } from '../auth';
import { argorantRequest } from '../common/client';

export const enrichAction = createAction({
  auth: argorantAuth,
  name: 'enrich',
  displayName: 'Enrich Person or Company',
  description: 'Look up a person by work email, or by name and company domain, or a company by its domain.',
  props: {
    email: Property.ShortText({ displayName: 'Work Email', required: false }),
    name: Property.ShortText({ displayName: 'Full Name', description: 'Together with the company domain.', required: false }),
    domain: Property.ShortText({ displayName: 'Company Domain', description: 'Alone it returns the company.', required: false }),
  },
  async run(context) {
    const { email, name, domain } = context.propsValue;
    if (!email && !domain) {
      throw new Error('Give a work email, or a company domain (optionally with a name).');
    }
    const body = email ? { email } : name ? { name, domain } : { domain };
    return argorantRequest({ apiKey: context.auth.secret_text, method: HttpMethod.POST, path: '/enrich', body });
  },
});
