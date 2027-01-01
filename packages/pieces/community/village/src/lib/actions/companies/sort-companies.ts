import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

const MAX_COMPANIES = 100;

export const sortCompanies = createAction({
  auth: villageAuth,
  name: 'sort_companies',
  classification: 'READ',
  displayName: 'Sort Companies',
  description:
    'Rank companies by how well your network connects you to people there, strongest first.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only ranking of a caller-supplied set of companies (up to 100 LinkedIn URLs or domains) by how strongly your network reaches people there, ordered strongest-first. Use when you already have specific companies to prioritize; to discover companies use Find Companies. Free. Pure query, safe to retry.',
    idempotent: true,
  },
  outputSchema: villageSchemas.sortCompanies,
  props: {
    companies: Property.Array({
      displayName: 'Companies',
      description: 'LinkedIn company URLs or domains, up to 100.',
      required: true,
    }),
  },
  async run(context) {
    const { companies } = context.propsValue;

    if (!Array.isArray(companies) || companies.length === 0) {
      throw new Error('At least one company URL is required');
    }
    if (companies.length > MAX_COMPANIES) {
      throw new Error(`Maximum ${MAX_COMPANIES} companies per request`);
    }

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/companies/sort`,
      body: {
        companies: companies.map((value) => String(value)),
      },
    });
    return response;
  },
});
