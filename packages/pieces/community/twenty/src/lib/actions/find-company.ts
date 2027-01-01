import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { twentyAuth } from '../auth';
import { twentyApi } from '../common/api';
import { findCompanyOutputSchema } from '../output-schemas';

export const findCompanyAction = createAction({
  auth: twentyAuth,
  name: 'find_company',
  outputSchema: findCompanyOutputSchema,
  classification: 'SEARCH',
  displayName: 'Find Company',
  description: 'Searches for company records in Twenty CRM.',
  audience: 'human',
  aiMetadata: { description: 'Looks up company records in Twenty CRM, optionally filtering by an exact-match company name and/or domain. Use to resolve a company to its record ID before updating or linking, or to check existence; returns at most 60 companies, and leaving both filters empty returns any 60. Idempotent: a read-only query with no side effects.', idempotent: true },
  props: {
    searchInfo: Property.MarkDown({
      value: 'Returns up to 60 companies. Names must match exactly, including capital letters. Leave every field empty to get any 60.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      displayName: 'Company Name',
      placeholder: 'Acme Inc',
      required: false,
    }),
    domainName: Property.ShortText({
      displayName: 'Domain Name',
      description: 'Website domain in lowercase, without https:// or www.',
      placeholder: 'acme.com',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search by',
      icon: 'filter',
      props: ['searchInfo', 'name', 'domainName'],
    },
  ],
  async run(context) {
    const { name, domainName } = context.propsValue;

    return await twentyApi.findCompanies({
      auth: context.auth,
      name,
      domainName,
    });
  },
});
