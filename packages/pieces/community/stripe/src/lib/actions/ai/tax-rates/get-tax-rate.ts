import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { taxRateOutputSchema } from '../../../output-schemas';
export const stripeGetTaxRate = createAction({
  name: 'get_tax_rate',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Tax Rate (Agent)',
  description: 'Retrieve a tax rate by its ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single tax rate by its ID (e.g., txr_...). Use List Tax Rates to discover IDs. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    tax_rate_id: Property.ShortText({
      displayName: 'Tax Rate ID',
      description:
        'The tax rate ID (e.g., txr_...). Obtain it from List Tax Rates.',
      required: true,
    }),
  },
  outputSchema: taxRateOutputSchema,
  async run(context) {
    const { tax_rate_id } = context.propsValue;
    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/tax_rates/${tax_rate_id}`,
    });
    return response;
  },
});
