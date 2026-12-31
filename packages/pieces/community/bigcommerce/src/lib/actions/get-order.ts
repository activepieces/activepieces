import { createAction, Property } from '@activepieces/pieces-framework';
import { bigcommerceAuth } from '../common/auth';
import { bigCommerceApiService } from '../common/requests';
import { orderOutputSchema } from '../common/schemas';
import { parsePositiveIntId } from '../common/shared-runs';

export const getOrder = createAction({
  auth: bigcommerceAuth,
  name: 'getOrder',
  classification: 'READ',
  displayName: 'Get Order',
  description: 'Gets details of an order',
  audience: 'both',
  aiMetadata: {
    description:
      'Retrieves the full details of a single BigCommerce order by its orderId. Use when you already have an order id (e.g. from an order trigger or List Orders) and need its data. Idempotent read-only lookup with no side effects.',
    idempotent: true,
  },
  outputSchema: orderOutputSchema,
  props: {
    orderId: Property.ShortText({
      displayName: 'Order ID',
      description: 'The ID of the order to retrieve',
      required: true,
    }),
  },
  async run(context) {
    return await bigCommerceApiService.fetchOrder({
      auth: context.auth.props,
      orderId: parsePositiveIntId({ value: context.propsValue.orderId, field: 'Order ID' }),
    });
  },
});
