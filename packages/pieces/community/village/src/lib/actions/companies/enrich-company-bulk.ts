import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

const MAX_IDENTIFIERS = 10;

type IdentifierType = 'domain' | 'linkedin_url' | 'url';

interface IdentifierRow {
  identifierType?: IdentifierType;
  identifierValue?: string;
}

export const enrichCompanyBulk = createAction({
  auth: villageAuth,
  name: 'enrich_company_bulk',
  classification: 'READ',
  displayName: 'Enrich Company (Bulk)',
  description:
    'Look up profiles for up to 10 companies at once. Each result holds the company data or an error.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only batch lookup of detailed firmographics for up to 10 companies, each identified by domain, LinkedIn URL, or generic url. Use when you already have multiple known companies; for one company use Enrich Company, and for criteria-based discovery use Search Companies. Per-row errors are returned for misses. Pure query, safe to retry.',
    idempotent: true,
  },
  props: {
    identifiers: Property.Array({
      displayName: 'Identifiers',
      description: 'Up to 10 companies, one per row.',
      properties: {
        identifierType: Property.StaticDropdown({
          displayName: 'Identifier Type',
          required: true,
          options: {
            options: [
              { label: 'Domain', value: 'domain' },
              { label: 'LinkedIn URL', value: 'linkedin_url' },
              { label: 'Any URL', value: 'url' },
            ],
          },
        }),
        identifierValue: Property.ShortText({
          displayName: 'Identifier Value',
          description: 'The domain, LinkedIn URL or link for this row.',
          placeholder: 'acme.com',
          required: true,
        }),
      },
      required: true,
      defaultValue: [],
    }),
  },
  async run(context) {
    const rows = (context.propsValue.identifiers ?? []) as IdentifierRow[];

    if (rows.length === 0) {
      throw new Error('At least one identifier is required');
    }
    if (rows.length > MAX_IDENTIFIERS) {
      throw new Error(`Maximum ${MAX_IDENTIFIERS} identifiers per bulk request`);
    }

    const identifiers = rows.map((row, index) => {
      if (!row.identifierType || !row.identifierValue) {
        throw new Error(
          `Identifier at index ${index} is missing an Identifier Type or Identifier Value`,
        );
      }
      return { [row.identifierType]: row.identifierValue };
    });

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${VILLAGE_API_BASE_URL}/v2/companies/enrich/bulk`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
      body: { identifiers },
    });
    return response.body;
  },
});
