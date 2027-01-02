import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi, HappyScribeApiError } from '../common/client';
import { happyScribeRows } from '../common/rows';

export const confirmOrderAction = createAction({
  auth: happyScribeAuth,
  name: 'confirm_order',
  displayName: 'Confirm Order',
  description: 'Submit an order that was created as a quote. This charges the HappyScribe account.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Submits an order that was created with Confirm Order off, which charges the HappyScribe account the price of the order and starts the work. Run it only after the price (Total Cents from Create Order or Get Order) has been accepted. HappyScribe refuses while the media is still being ingested (wait a minute and retry) and when the order was already submitted. It cannot be undone from here.',
    idempotent: false,
  },
  props: {
    orderId: Property.ShortText({
      displayName: 'Order ID',
      description: 'The ID of the order to submit and pay for, from a Create Order or Create Translation Order step.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const orderId = propsValue.orderId.trim();
    const body = await happyScribeApi
      .call({
        apiKey: auth.secret_text,
        method: HttpMethod.POST,
        path: `/orders/${encodeURIComponent(orderId)}/confirm`,
      })
      .catch((error: unknown) => {
        if (error instanceof HappyScribeApiError && error.status === 409) {
          throw new Error(
            'HappyScribe is still ingesting the media of this order, so it cannot be confirmed yet. Wait a minute and run the step again, or create the order with Confirm Order on.'
          );
        }
        throw error;
      });
    const order = happyScribeRows.order(body);
    return { ...order, id: order['id'] ?? orderId };
  },
});
