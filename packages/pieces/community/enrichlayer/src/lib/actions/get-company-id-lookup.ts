import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerApiCall } from '../common/client';
import { ENDPOINTS } from '../common/constants';
import { enrichlayerAuth } from '../auth';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "vanity_id",
      "label": "Vanity ID"
    }
  ]
};

export const getCompanyIdLookup = createAction({
  name: 'get_company_id_lookup',
  auth: enrichlayerAuth,
  displayName: 'Look Up Company by Numeric ID',
  description:
    'Resolve the vanity ID of a company from its numeric ID (0 credits)',
  audience: 'both',
  classification: 'READ',
  outputSchema,
  aiMetadata: {
    description:
      "Resolve a company's vanity (public) identifier from its internal immutable numeric ID. Read-only, free, and safe to retry. Use only when you have the numeric company ID and need the vanity slug (returned as vanity_id, e.g. google; the company URL is https://www.linkedin.com/company/<vanity_id>); to find a company by name or domain use Look Up Company instead.",
    idempotent: true,
  },
  props: {
    id: Property.ShortText({
      displayName: 'Numeric Company ID',
      description:
        "The company's internal, immutable numeric ID (e.g., 1441 for Google)",
      required: true,
    }),
  },
  async run(context) {
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.COMPANY_ID_LOOKUP,
      queryParams: {
        id: context.propsValue.id,
      },
    });
  },
});
