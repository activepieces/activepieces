import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { leadboxerAuth } from '../auth';
import { leadboxerApi } from '../common/client';

export const findWorkEmailAction = createAction({
  auth: leadboxerAuth,
  name: 'find_work_email',
  displayName: 'Find Work Email for Person',
  description: 'Find a work email from a LinkedIn URL, or from name and company domain. Costs 25 credits per email found.',
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      "Find a person's work email address from their LinkedIn profile URL, or from first name, last name and company domain. Use on people returned by Find People by Persona. Returns found=false when no email is found, which costs nothing. Read-only; costs 25 LeadBoxer credits per email found.",
    idempotent: true,
  },
  props: {
    linkedinUrl: Property.ShortText({
      displayName: 'LinkedIn URL',
      description: 'LinkedIn profile URL. Use this, or first name, last name and company domain.',
      required: false,
    }),
    firstName: Property.ShortText({
      displayName: 'First Name',
      required: false,
    }),
    lastName: Property.ShortText({
      displayName: 'Last Name',
      required: false,
    }),
    domain: Property.ShortText({
      displayName: 'Company Domain',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const { linkedinUrl, firstName, lastName, domain } = propsValue;
    if (!linkedinUrl && !(firstName && lastName && domain)) {
      throw new Error('Provide a LinkedIn URL, or first name, last name and company domain.');
    }
    return leadboxerApi.lookup<Record<string, unknown>>({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/persona-email-lookup',
      body: { linkedinUrl, firstName, lastName, domain },
    });
  },
});
