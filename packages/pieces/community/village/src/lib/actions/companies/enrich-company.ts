import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

export const enrichCompany = createAction({
  auth: villageAuth,
  name: 'enrich_company',
  classification: 'READ',
  displayName: 'Enrich Company',
  description:
    'Get a company profile: name, website, LinkedIn page, logo, size, industry, founded year and description.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only firmographic lookup for one company you can already identify by domain, LinkedIn URL, or generic url (supply exactly one). Use when you have the identifier; for multiple companies use Enrich Company (Bulk), and to find companies by criteria use Search Companies. Pure query, safe to retry.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'company',
      display: 'section',
      label: 'Company',
      icon: 'tag',
      props: ['info', 'domain', 'linkedin_url', 'url'],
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
  },
  async run(context) {
    const { domain, linkedin_url, url } = context.propsValue;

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
        : { url: String(url) };

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${VILLAGE_API_BASE_URL}/v2/companies/enrich`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
      body: identifier,
    });
    return response.body;
  },
});
