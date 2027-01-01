import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi, VILLAGE_ENRICH_MODE_OPTIONS } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

const MAX_BULK_IDENTIFIERS = 10;
const IDENTIFIER_TYPE_LINKEDIN = 'linkedin_url';
const IDENTIFIER_TYPE_URL = 'url';

type IdentifierRow = {
  identifierType?: string;
  identifierValue?: string;
};

export const enrichPersonBulk = createAction({
  auth: villageAuth,
  name: 'enrich_person_bulk',
  classification: 'READ',
  displayName: 'Enrich Person (Bulk)',
  description:
    'Get detailed profiles for up to 10 people in one request.',
  audience: 'human',
  aiMetadata: {
    description:
      'Retrieve detailed profiles for up to 10 people in one call, each identified by a LinkedIn URL or generic URL. Read-only and idempotent; partial results are returned with per-person success or error status when some lookups fail. Use for full profile enrichment; use Enrich Person Email when only an email address is needed.',
    idempotent: true,
  },
  outputSchema: villageSchemas.enrichPersonBulk,
  props: {
    identifiers: Property.Array({
      displayName: 'Identifiers',
      description: 'Up to 10 people, one per row.',
      required: true,
      defaultValue: [],
      properties: {
        identifierType: Property.StaticDropdown({
          displayName: 'Identifier Type',
          required: true,
          options: {
            options: [
              { label: 'LinkedIn URL', value: IDENTIFIER_TYPE_LINKEDIN },
              { label: 'Any URL', value: IDENTIFIER_TYPE_URL },
            ],
          },
        }),
        identifierValue: Property.ShortText({
          displayName: 'Identifier Value',
          description: 'The LinkedIn URL or link for this row.',
          placeholder: 'https://www.linkedin.com/in/janedoe',
          required: true,
        }),
      },
    }),
    mode: Property.StaticDropdown({
      displayName: 'Cache Mode',
      description:
        'cached_first (default) charges credits only when Village has to fetch live data; cached_only never charges and returns per-item not found on a cache miss; realtime_only always fetches live and charges when found.',
      required: false,
      options: { options: VILLAGE_ENRICH_MODE_OPTIONS },
    }),
  },
  async run(context) {
    const { identifiers } = context.propsValue;

    if (!Array.isArray(identifiers) || identifiers.length === 0) {
      throw new Error('At least one identifier is required.');
    }
    if (identifiers.length > MAX_BULK_IDENTIFIERS) {
      throw new Error(`Maximum ${MAX_BULK_IDENTIFIERS} identifiers per bulk request.`);
    }

    const rows: IdentifierRow[] = villageApi.objectRows(identifiers).map((row) => ({
      identifierType: villageApi.rowText({ row, key: 'identifierType' }),
      identifierValue: villageApi.rowText({ row, key: 'identifierValue' }),
    }));
    const body = {
      identifiers: rows.map((row, index) => {
        if (!row?.identifierType || !row?.identifierValue) {
          throw new Error(
            `Identifier at index ${index} is missing an Identifier Type or Identifier Value.`,
          );
        }
        return { [row.identifierType]: row.identifierValue };
      }),
    };

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/people/enrich/bulk`,
      body: context.propsValue.mode ? { ...body, mode: context.propsValue.mode } : body,
    });
    return response;
  },
});
