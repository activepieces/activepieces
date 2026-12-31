import { stripeAiProps } from '../../../common/ai-props';
import { stripeUtils } from '../../../common/utils';
import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { priceOutputSchema } from '../../../output-schemas';
export const stripeUpdatePrice = createAction({
  name: 'update_price',
  classification: 'WRITE',
  auth: stripeAuth,
  displayName: 'Update Price (Agent)',
  description: 'Update or archive a Stripe price.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Updates a Stripe price (set active=false to archive it, or edit its nickname/metadata). The unit amount is immutable — create a new price to change it. active takes true, false or unchanged; leave it out or pass unchanged to keep the price active or archived as it is. Only the fields you supply change. Idempotent: re-applying the same update converges.',
    idempotent: true,
  },
  props: {
    price_id: Property.ShortText({
      displayName: 'Price ID',
      description:
        'The price ID (e.g., price_...). Obtain it from List/Search Prices.',
      required: true,
    }),
    active: stripeAiProps.triStateProp({
      displayName: 'Active',
      description:
        'Yes restores the price, No archives it (no list: "true"/"false").',
    }),
    nickname: Property.ShortText({
      displayName: 'Nickname',
      required: false,
    }),
    metadata: Property.Json({
      displayName: 'Metadata',
      required: false,
    }),
  },
  outputSchema: priceOutputSchema,
  async run(context) {
    const { price_id, nickname, metadata } = context.propsValue;
    const active = stripeUtils.triStateValue({
      value: context.propsValue.active,
      displayName: 'Active',
    });

    const body: { [key: string]: unknown } = {};
    if (active !== undefined) body.active = active;
    if (nickname) body.nickname = nickname;
    if (metadata && typeof metadata === 'object') {
      Object.keys(metadata).forEach((key) => {
        body[`metadata[${key}]`] = metadata[key];
      });
    }

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.POST,
      path: `/prices/${price_id}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    return response;
  },
});
