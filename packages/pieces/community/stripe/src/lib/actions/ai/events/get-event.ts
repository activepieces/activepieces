import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { eventOutputSchema } from '../../../output-schemas';
export const stripeGetEvent = createAction({
  name: 'get_event',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Event (Agent)',
  description: 'Retrieve a single Stripe event by its ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single Stripe event by its ID (e.g., evt_...), including the object snapshot it carried. Use List Events or a webhook payload to obtain the ID. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    event_id: Property.ShortText({
      displayName: 'Event ID',
      description:
        'The event ID (e.g., evt_...). Obtain it from List Events or a webhook payload.',
      required: true,
    }),
  },
  outputSchema: eventOutputSchema,
  async run(context) {
    const { event_id } = context.propsValue;
    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/events/${event_id}`,
    });
    return response;
  },
});
