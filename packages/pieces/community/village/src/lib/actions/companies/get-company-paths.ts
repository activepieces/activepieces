import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const getCompanyPaths = createAction({
  auth: villageAuth,
  name: 'get_company_paths',
  classification: 'SEARCH',
  displayName: 'Get Company Paths',
  description:
    'Find the people at a company you can reach through your network, ranked by connection strength.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only lookup of the reachable employees at one company (identified by domain, LinkedIn URL, or generic url; supply exactly one), ranked by connection strength. Use when you want the actual people to approach; for a cheaper exists/score screen first use Check Company Paths. Costs 2 credits per page of up to 50 people and needs a balance of at least 2. Cursor-paginated.',
    idempotent: true,
  },
  outputSchema: villageSchemas.getCompanyPaths,
  propertyGroups: [
    {
      key: 'company',
      display: 'section',
      label: 'Company',
      icon: 'tag',
      props: ['info', 'domain', 'linkedin_url', 'url'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'filter',
      props: ['limit', 'connection_degrees'],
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
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Results per page, up to 50. Empty: 25.',
      required: false,
      display: 'stepper',
      min: 1,
      max: 50,
      step: 1,
    }),
    connection_degrees: Property.Array({
      displayName: 'Connection Degrees',
      description: 'Add 1 (direct), 2 or 3 to keep only those connection degrees.',
      required: false,
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      description: "Next-page cursor from the previous run's output.",
      placeholder: 'Leave empty for the first page',
      required: false,
      advanced: true,
    }),
  },
  async run(context) {
    const { domain, linkedin_url, url, cursor, limit, connection_degrees } = context.propsValue;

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

    const degrees = parseConnectionDegrees({ values: connection_degrees });

    const body: Record<string, unknown> = { ...identifier };
    if (cursor) body['cursor'] = cursor;
    if (limit !== undefined) body['limit'] = limit;
    if (degrees.length > 0) body['connection_degrees'] = degrees;

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/companies/paths`,
      body,
    });
    return response;
  },
});

function parseConnectionDegrees({ values }: { values: unknown }): number[] {
  if (!Array.isArray(values)) {
    return [];
  }
  return values
    .map((value) => String(value).trim())
    .filter((value) => value !== '')
    .map((value) => {
      const degree = Number(value);
      if (degree !== 1 && degree !== 2 && degree !== 3) {
        throw new Error('Connection Degrees accepts only 1, 2 or 3.');
      }
      return degree;
    });
}
