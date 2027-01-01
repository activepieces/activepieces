import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { leadboxerAuth } from '../auth';
import { leadboxerApi } from '../common/client';

export const lookupEmailAction = createAction({
  auth: leadboxerAuth,
  name: 'lookup_email',
  displayName: 'Lookup Work Email',
  description: 'Get the professional profile behind a work email. Costs 50 credits per profile found.',
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      'Return the professional profile behind a work email address: full name, headline, LinkedIn URL, seniority, job function, location and work history. Optional name and company hints improve matching. Returns found=false when no one is found, which costs nothing. Read-only; costs 50 LeadBoxer credits per profile found.',
    idempotent: true,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'The work email address to look up.',
      required: true,
    }),
    firstName: Property.ShortText({
      displayName: 'First Name',
      description: 'Optional. Improves matching.',
      required: false,
    }),
    lastName: Property.ShortText({
      displayName: 'Last Name',
      description: 'Optional. Improves matching.',
      required: false,
    }),
    companyName: Property.ShortText({
      displayName: 'Company Name',
      description: 'Optional. Improves matching.',
      required: false,
    }),
    companyDomain: Property.ShortText({
      displayName: 'Company Domain',
      description: 'Optional. Improves matching.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    return leadboxerApi.lookup<Record<string, unknown>>({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/email-lookup',
      body: {
        email: propsValue.email.trim(),
        firstName: propsValue.firstName,
        lastName: propsValue.lastName,
        companyName: propsValue.companyName,
        companyDomain: propsValue.companyDomain,
      },
    });
  },
});
