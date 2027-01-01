import { emailitSchemas } from '../common/output-schemas';
import { createEmailitWebhookTrigger } from '../common/webhook';

const sampleObject = {
  id: 'em_2xGk7Lr3XcB8pQ1wYzK4dTfG9hJ',
  object: 'email',
  from: 'billing@acme.com',
  to: 'invalid@example.com',
  subject: 'Your receipt #1042',
  status: 'bounced',
  meta: { order_id: '1042' },
  created_at: '2026-10-01T09:14:01.207Z',
  updated_at: '2026-10-01T09:14:05.119Z',
};

export const emailBouncedTrigger = createEmailitWebhookTrigger({
  name: 'email_bounced',
  displayName: 'Email Bounced',
  description:
    'Triggers immediately when an email permanently bounces, receives a delayed bounce report, or exhausts retries.',
  aiDescription:
    'Fires via a signed Emailit webhook whenever an outbound email permanently bounces, receives a delayed DSN bounce report, or exhausts delivery retries (email.bounced). Returns the event envelope and bounced email object.',
  outputSchema: emailitSchemas.emailWebhookEvent,
  events: ['email.bounced'],
  sampleData: {
    event_id: 'evt_2xGk8Pq2WcE6tS9uMnX4fZiD7bQ',
    type: 'email.bounced',
    object: sampleObject,
    data: { object: sampleObject },
  },
});
