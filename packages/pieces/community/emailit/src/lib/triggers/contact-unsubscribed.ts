import { emailitClient } from '../common/client';
import { emailitDropdowns } from '../common/dropdowns';
import { emailitSchemas } from '../common/output-schemas';
import { createEmailitWebhookTrigger, getEventObject } from '../common/webhook';

const sampleObject = {
  id: 'sub_2xGk7Nq1VbD5sR8tLmW3eYhC6aP',
  object: 'subscriber',
  subscribed: false,
  subscribed_at: '2026-09-15T08:00:00.000Z',
  unsubscribed_at: '2026-10-01T13:00:00.000Z',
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
  previous: {
    subscribed: true,
    unsubscribed_at: null,
  },
  updated_at: '2026-10-01T13:00:00.000Z',
  created_at: '2026-09-15T08:00:00.000Z',
};

export const contactUnsubscribedTrigger = createEmailitWebhookTrigger({
  name: 'contact_unsubscribed',
  displayName: 'Contact Unsubscribed',
  description:
    'Triggers immediately when a contact unsubscribes from an audience, unsubscribes globally, clicks an email unsubscribe link, or is removed from an audience.',
  aiDescription:
    'Fires via a signed Emailit webhook whenever a contact unsubscribes from an audience, is removed from an audience, unsubscribes globally, or clicks an unsubscribe link (subscriber.updated, subscriber.deleted, email.unsubscribed, contact.updated). Non-unsubscribe edits are filtered out automatically.',
  outputSchema: emailitSchemas.subscriberWebhookEvent,
  events: [
    'subscriber.updated',
    'subscriber.deleted',
    'email.unsubscribed',
    'contact.updated',
  ],
  props: {
    audience_id: emailitDropdowns.audienceFilter({
      description:
        'Optional. Only trigger for unsubscribes or removals from this specific audience. Leave blank to include all audiences and global/email unsubscribes.',
    }),
  },
  filterEvent(event, propsValue) {
    const obj = getEventObject(event);
    const targetAudienceId =
      typeof propsValue.audience_id === 'string' ? propsValue.audience_id.trim() : '';

    if (event.type === 'subscriber.updated') {
      if (obj['subscribed'] !== false) {
        return false;
      }
      const previous = emailitClient.isRecord(obj['previous']) ? obj['previous'] : undefined;
      if (previous && previous['subscribed'] === false) {
        return false;
      }
      if (targetAudienceId) {
        const audience = emailitClient.isRecord(obj['audience']) ? obj['audience'] : undefined;
        return audience?.['id'] === targetAudienceId || obj['audience_id'] === targetAudienceId;
      }
      return true;
    }

    if (event.type === 'subscriber.deleted') {
      if (targetAudienceId) {
        const audience = emailitClient.isRecord(obj['audience']) ? obj['audience'] : undefined;
        return audience?.['id'] === targetAudienceId || obj['audience_id'] === targetAudienceId;
      }
      return true;
    }

    if (event.type === 'email.unsubscribed') {
      return !targetAudienceId;
    }

    if (event.type === 'contact.updated') {
      if (targetAudienceId) {
        return false;
      }
      if (obj['unsubscribed'] !== true) {
        return false;
      }
      const previous = emailitClient.isRecord(obj['previous']) ? obj['previous'] : undefined;
      if (previous && previous['unsubscribed'] !== false) {
        return false;
      }
      return true;
    }

    return false;
  },
  sampleData: {
    event_id: 'evt_2xGl3Uv7BhJ1yX4zRsC9kEnI2gV',
    type: 'subscriber.updated',
    object: sampleObject,
    data: { object: sampleObject },
  },
});
