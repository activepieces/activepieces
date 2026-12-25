import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const createPurchasesBatch = createAction({
  name: 'create_purchases_batch',
  classification: 'WRITE',
  auth: talkableAuth,
  displayName: 'Create batch of purchases',
  description: 'Create batch of purchases in Talkable',
  audience: 'both',
  aiMetadata: { description: 'Record multiple purchase origins in Talkable in one call by passing an array of purchase objects (each keyed to a customer email). Use to ingest orders in bulk rather than one at a time; optionally create campaign offers for them. Not idempotent: each call posts the purchases again, so avoid resubmitting the same batch.', idempotent: false },
  props: {
    create_offers: Property.Checkbox({
      displayName: 'Create offers',
      description: 'Create offers for campaign',
      required: false,
      defaultValue: false,
    }),
    purchases: Property.Json({
      displayName: 'Purchases',
      description: 'Array of purchases. On a multi-currency site each row needs `currency_iso_code`. Example: [{"email": "customer@example.com", "order_number": "20", "subtotal": 100.44, "currency_iso_code": "USD"}]',
      required: false,
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    const { purchases, create_offers } = context.propsValue;
    if (!Array.isArray(purchases)) {
      throw new Error('Purchases must be a JSON array.');
    }
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.POST,
      path: ['origins', 'batch', 'purchases'],
      body: { site_slug: site, data: purchases, create_offers },
    });
  },
});
