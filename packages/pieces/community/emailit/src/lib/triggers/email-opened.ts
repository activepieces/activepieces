import { emailitSchemas } from '../common/output-schemas';
import { createEmailitWebhookTrigger } from '../common/webhook';

const sampleObject = {
  id: 'em_2xGk7Lr3XcB8pQ1wYzK4dTfG9hJ',
  object: 'email',
  from: 'newsletter@acme.com',
  to: 'ada@example.com',
  subject: 'Your weekly digest',
  status: 'delivered',
  meta: { campaign: 'weekly-digest' },
  created_at: '2026-10-01T09:14:01.207Z',
  updated_at: '2026-10-01T09:22:18.400Z',
};

export const emailOpenedTrigger = createEmailitWebhookTrigger({
  name: 'email_opened',
  displayName: 'Email Opened',
  description:
    'Triggers immediately when a recipient opens an email with open tracking enabled in Emailit.',
  aiDescription:
    'Fires via a signed Emailit webhook whenever an email tracking pixel is loaded by a recipient (email.loaded). Returns the event ID, event type, and email object with id, from, to, subject, and metadata.',
  outputSchema: emailitSchemas.emailWebhookEvent,
  events: ['email.loaded'],
  sampleData: {
    event_id: 'evt_2xGl4Vw8CiK2zY5aStD0lFoJ3hW',
    type: 'email.loaded',
    object: sampleObject,
    data: { object: sampleObject },
  },
});
