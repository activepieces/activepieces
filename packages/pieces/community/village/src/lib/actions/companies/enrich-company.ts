import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi, VILLAGE_ENRICH_MODE_OPTIONS } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const enrichCompany = createAction({
  auth: villageAuth,
  name: 'enrich_company',
  classification: 'READ',
  displayName: 'Enrich Company',
  description:
    'Get a company profile: name, website, LinkedIn page, logo, size, industry, founded year and description. A live fetch costs Village credits; pick Cached only in Cache Mode to never be charged.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only firmographic lookup for one company you can already identify by domain, LinkedIn URL, or generic url (supply exactly one). Use when you have the identifier; to find companies by criteria use Find Companies. Cost: free when Village has the company cached; a live fetch costs credits. Set mode to "cached_only" to never spend credits (a cache miss then returns not found). Read-only.',
    idempotent: true,
  },
  outputSchema: villageSchemas.enrichCompany,
  propertyGroups: [
    {
      key: 'company',
      display: 'section',
      label: 'Company',
      icon: 'tag',
      props: ['info', 'domain', 'linkedin_url', 'url'],
    },
    {
      key: 'options',
      display: 'section',
      label: 'Options',
      icon: 'sliders',
      props: ['mode'],
    },
  ],
  props: {
    info: Property.MarkDown({
      value: 'Fill in exactly one of Domain, LinkedIn URL or URL.',
      variant: MarkdownVariant.INFO,
    }),
    domain: Property.ShortText({
      displayName: 'Domain',
      description: "The company's website domain.",
      placeholder: 'acme.com',
      required: false,
    }),
    linkedin_url: Property.ShortText({
      displayName: 'LinkedIn URL',
      description: "The company's LinkedIn page.",
      placeholder: 'https://www.linkedin.com/company/acme',
      required: false,
    }),
    url: Property.ShortText({
      displayName: 'URL',
      description: 'Any link to the company; Village works out the type.',
      placeholder: 'https://acme.com/about',
      required: false,
    }),
    mode: Property.StaticDropdown({
      displayName: 'Cache Mode',
      description:
        'cached_first (default) charges credits only when Village has to fetch live data; cached_only never charges and returns not found on a cache miss; realtime_only always fetches live and charges when found.',
      required: false,
      options: { options: VILLAGE_ENRICH_MODE_OPTIONS },
    }),
  },
  async run(context) {
    const { domain, linkedin_url, url, mode } = context.propsValue;

    const provided = [domain, linkedin_url, url].filter((value) => value !== undefined && value !== '');
    if (provided.length === 0) {
      throw new Error('Fill in exactly one of Domain, LinkedIn URL or URL.');
    }
    if (provided.length > 1) {
      throw new Error('Fill in only one of Domain, LinkedIn URL or URL.');
    }

    const identifier: Record<string, string> = domain
      ? { domain }
      : linkedin_url
        ? { linkedin_url }
        : { url: url ?? '' };
    if (mode) {
      identifier['mode'] = mode;
    }

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/companies/enrich`,
      body: identifier,
    });
    return response;
  },
});
