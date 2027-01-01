import { emailitSchemas } from '../common/output-schemas';
import { createEmailitWebhookTrigger } from '../common/webhook';

const sampleObject = {
  id: 'em_2xGk7Lr3XcB8pQ1wYzK4dTfG9hJ',
  object: 'email',
  from: 'billing@acme.com',
  to: 'ada@example.com',
  subject: 'Your receipt #1042',
  status: 'delivered',
  meta: { order_id: '1042' },
  created_at: '2026-10-01T09:14:01.207Z',
  updated_at: '2026-10-01T09:14:03.512Z',
};

export const emailDeliveredTrigger = createEmailitWebhookTrigger({
  name: 'email_delivered',
  displayName: 'Email Delivered',
  description:
    'Triggers immediately when a recipient mail server accepts an email sent through Emailit.',
  aiDescription:
    'Fires via a signed Emailit webhook whenever an outbound email is accepted by the recipient mail server (email.delivered). The payload includes the event ID, event type, and email object with id, from, to, subject, status, and custom metadata.',
  outputSchema: emailitSchemas.emailWebhookEvent,
  events: ['email.delivered'],
  sampleData: {
    event_id: 'evt_2xGk7Nq1VbD5sR8tLmW3eYhC6aP',
    type: 'email.delivered',
    object: sampleObject,
    data: { object: sampleObject },
  },
});
