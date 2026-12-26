import { emailitClient } from '../common/client';
import { emailitDropdowns } from '../common/dropdowns';
import { emailitSchemas } from '../common/output-schemas';
import { createEmailitWebhookTrigger, getEventObject } from '../common/webhook';

const sampleObject = {
  id: 'sub_2xGk7Nq1VbD5sR8tLmW3eYhC6aP',
  object: 'subscriber',
  subscribed: true,
  subscribed_at: '2026-10-01T12:30:00.000Z',
  unsubscribed_at: null,
  audience: {
    id: 'aud_3zR8tY2uI6oP4aS1dF9gH7jK5lM',
    name: 'Product updates',
  },
  contact: {
    id: 'con_2xFh3Ka9LmP2nR6tVwB8cDqY5sZ',
    email: 'ada@example.com',
    first_name: 'Ada',
    last_name: 'Lovelace',
    custom_fields: {},
  },
  created_at: '2026-10-01T12:30:00.000Z',
};

export const contactSubscribedTrigger = createEmailitWebhookTrigger({
  name: 'contact_subscribed',
  displayName: 'Contact Subscribed',
  description:
    'Triggers immediately when a contact subscribes or resubscribes to an Emailit audience.',
  aiDescription:
    'Fires via a signed Emailit webhook whenever a contact subscribes or resubscribes to an Emailit audience (subscriber.created and subscriber.resubscribed, ignoring records created unsubscribed). Optionally filter to a single audience.',
  outputSchema: emailitSchemas.subscriberWebhookEvent,
  events: ['subscriber.created', 'subscriber.resubscribed'],
  props: {
    audience_id: emailitDropdowns.audienceFilter({
      description:
        'Optional. Only trigger when a contact subscribes to this specific audience. Leave blank for all audiences.',
    }),
  },
  filterEvent(event, propsValue) {
    const obj = getEventObject(event);

    // Ignore subscriber.created records created directly in an unsubscribed state.
    if (event.type === 'subscriber.created' && obj['subscribed'] === false) {
      return false;
    }

    const targetAudienceId =
      typeof propsValue.audience_id === 'string' ? propsValue.audience_id.trim() : '';
    if (!targetAudienceId) {
      return true;
    }

    const audience = emailitClient.isRecord(obj['audience']) ? obj['audience'] : undefined;
    return audience?.['id'] === targetAudienceId || obj['audience_id'] === targetAudienceId;
  },
  sampleData: {
    event_id: 'evt_2xGl2Tu6AgI0xW3yQrB8jDmH1fU',
    type: 'subscriber.created',
    object: sampleObject,
    data: { object: sampleObject },
  },
});
