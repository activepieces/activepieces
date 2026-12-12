import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { leadboxerAuth } from '../auth';
import { leadboxerApi } from '../common/client';

export const lookupDomainAction = createAction({
  auth: leadboxerAuth,
  name: 'lookup_domain',
  displayName: 'Lookup Company Domain',
  description: 'Get company details from a domain. Costs 10 credits per request.',
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      'Enrich a company domain with firmographics: name, industry, employee range, description, address and social links. Use when you have a company website domain. Returns found=false when the company is unknown. Read-only; costs 10 LeadBoxer credits per request.',
    idempotent: true,
  },
  props: {
    domain: Property.ShortText({
      displayName: 'Domain',
      description: 'Company website domain, without https:// or www.',
      placeholder: 'leadboxer.com',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    return leadboxerApi.lookup<Record<string, unknown>>({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: '/domain-lookup',
      query: { domain: propsValue.domain.trim() },
    });
  },
});
