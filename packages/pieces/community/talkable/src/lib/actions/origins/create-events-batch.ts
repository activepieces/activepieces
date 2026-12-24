import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const createEventsBatch = createAction({
  name: 'create_events_batch',
  classification: 'WRITE',
  auth: talkableAuth,
  displayName: 'Create batch of events',
  description: 'Create batch of events in Talkable',
  audience: 'both',
  aiMetadata: { description: 'Record multiple non-purchase event origins in Talkable in one call by passing an array of event objects (each keyed to a customer email). Use to ingest events in bulk rather than one at a time; optionally create campaign offers for them. Not idempotent: each call posts the events again, so avoid resubmitting the same batch.', idempotent: false },
  props: {
    create_offers: Property.Checkbox({
      displayName: 'Create offers',
      description: 'Create offers for campaign',
      required: false,
      defaultValue: false,
    }),
    events: Property.Json({
      displayName: 'Events',
      description: 'Array of events. Example: [{"email": "customer@example.com", "event_category": "signup", "event_number": "42", "subtotal": 0, "currency_iso_code": "USD"}]',
      required: false,
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.POST,
      path: ['origins', 'batch', 'events'],
      body: {
        site_slug: site,
        data: context.propsValue.events,
        create_offers: context.propsValue.create_offers,
      },
    });
  },
});
