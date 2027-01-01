import { emailitSchemas } from '../common/output-schemas';
import { createEmailitWebhookTrigger } from '../common/webhook';

const sampleObject = {
  id: 'em_2xGk7Lr3XcB8pQ1wYzK4dTfG9hJ',
  object: 'email',
  from: 'billing@acme.com',
  to: 'ada@example.com',
  subject: 'Your receipt #1042',
  status: 'failed',
  meta: { order_id: '1042' },
  created_at: '2026-10-01T09:14:01.207Z',
  updated_at: '2026-10-01T09:14:09.821Z',
};

export const emailFailedTrigger = createEmailitWebhookTrigger({
  name: 'email_failed',
  displayName: 'Email Failed or Rejected',
  description:
    'Triggers immediately when an email fails delivery or is rejected before delivery.',
  aiDescription:
    'Fires via a signed Emailit webhook whenever an email permanently fails delivery or is rejected (email.failed or email.rejected). Returns the event ID, event type, and email object so flows can alert or retry.',
  outputSchema: emailitSchemas.emailWebhookEvent,
  events: ['email.failed', 'email.rejected'],
  sampleData: {
    event_id: 'evt_2xGl6Xy0EkM4bA7cUvF2nHqL5jY',
    type: 'email.failed',
    object: sampleObject,
    data: { object: sampleObject },
  },
});
