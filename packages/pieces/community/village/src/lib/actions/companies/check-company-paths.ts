import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const checkCompanyPaths = createAction({
  auth: villageAuth,
  name: 'check_company_paths',
  classification: 'READ',
  displayName: 'Check Company Paths',
  description:
    'Check whether you have a connection to a company, with a score and reachable people count.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only lightweight check of whether any introduction paths to a company exist, identified by domain, LinkedIn URL, or generic url (supply exactly one). Use as a cheap yes/no-with-score screen before calling Get Company Paths, which returns the actual reachable employees. Free. Pure query, safe to retry.',
    idempotent: true,
  },
  outputSchema: villageSchemas.checkCompanyPaths,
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
        : { url: url ?? '' };

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/companies/paths/check`,
      body: identifier,
    });
    return response;
  },
});
