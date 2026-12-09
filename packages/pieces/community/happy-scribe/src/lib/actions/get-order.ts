import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeRows } from '../common/rows';

export const getOrderAction = createAction({
  auth: happyScribeAuth,
  name: 'get_order',
  displayName: 'Get Order',
  description: 'Check an order: its state, its price and the transcriptions it made',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads one order by its ID: State (incomplete means a quote not yet confirmed; submitted means in progress; fulfilled means ready; also locked, failed, canceled, expired), the price in cents, and the IDs and states of the transcriptions it produces. Use Transcription ID with Get Transcription or Export Transcription once the order is fulfilled. Safe to repeat.',
    idempotent: true,
  },
  props: {
    orderId: Property.ShortText({
      displayName: 'Order ID',
      description: 'The ID from a Create Order or Create Translation Order step. Map it from that step.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await happyScribeApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/orders/${encodeURIComponent(propsValue.orderId.trim())}`,
    });
    return happyScribeRows.order(body);
  },
});
