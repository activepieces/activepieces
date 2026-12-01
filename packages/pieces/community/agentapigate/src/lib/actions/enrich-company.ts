import { createAction, Property } from '@activepieces/pieces-framework';
import { agentapigateAuth } from '../common/auth';
import { agentapigateGet } from '../common/client';

export const enrichCompanyAction = createAction({
  auth: agentapigateAuth,
  name: 'enrich_company',
  displayName: 'Enrich Company Profile',
  description: 'Enrich company venture profile or website contacts & tech stack by corporate domain.',
  props: {
    domain: Property.ShortText({
      displayName: 'Company Domain',
      description: 'Corporate root domain or homepage URL (e.g. stripe.com, linear.app).',
      required: true,
    }),
    enrichmentSource: Property.StaticDropdown({
      displayName: 'Enrichment Source',
      description: 'Dataset used to enrich the company domain.',
      required: false,
      defaultValue: 'crunchbaseDomain',
      options: {
        disabled: false,
        options: [
          {
            label: 'Crunchbase Venture Profile by Domain',
            value: 'crunchbaseDomain',
          },
          {
            label: 'Website Contacts & Tech Stack',
            value: 'contactsAndTech',
          },
        ],
      },
    }),
    format: Property.StaticDropdown({
      displayName: 'Response Format',
      description: 'Token-optimized output format.',
      required: false,
      defaultValue: 'compact',
      options: {
        disabled: false,
        options: [
          { label: 'Compact JSON (-75% tokens)', value: 'compact' },
          { label: 'Canonical JSON', value: 'json' },
          { label: 'LLM Markdown (-85% tokens)', value: 'md' },
        ],
      },
    }),
  },
  async run(context) {
    const path =
      context.propsValue.enrichmentSource === 'contactsAndTech'
        ? '/v1/b2b/website/contacts_and_tech'
        : '/v1/b2b/crunchbase/company_by_domain';
    return agentapigateGet({
      apiKey: context.auth,
      path,
      queryParams: {
        domain: context.propsValue.domain,
        format: context.propsValue.format ?? 'compact',
      },
    });
  },
});
