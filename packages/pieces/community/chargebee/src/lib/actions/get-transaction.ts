import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeRequest, encodeId } from '../common/client';
import { transactionEnvelopeSchema } from '../common/output-schemas';

export const getTransaction = createAction({
  name: 'get_transaction',
  classification: 'READ',
  auth: chargebeeAuth,
  displayName: 'Get Transaction',
  description: 'Retrieve a Chargebee transaction by ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetch one Chargebee transaction (payment, refund or authorization) by its ID, including status, amount in minor currency units, gateway and error text. Use List Transactions to find IDs. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: transactionEnvelopeSchema,
  props: {
    transaction_id: Property.ShortText({
      displayName: 'Transaction ID',
      required: true,
    }),
  },
  async run(context) {
    return await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.GET,
      path: `/transactions/${encodeId({ value: context.propsValue.transaction_id, label: 'Transaction ID' })}`,
      operation: 'get transaction',
    });
  },
});
