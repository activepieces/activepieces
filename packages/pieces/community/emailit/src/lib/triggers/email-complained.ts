import { emailitSchemas } from '../common/output-schemas';
import { createEmailitWebhookTrigger } from '../common/webhook';

const sampleObject = {
  id: 'em_2xGk7Lr3XcB8pQ1wYzK4dTfG9hJ',
  object: 'email',
  from: 'newsletter@acme.com',
  to: 'ada@example.com',
  subject: 'Monthly product update',
  status: 'complained',
  complaint_type: 'abuse',
  complained_at: '2026-10-01T10:02:14.000Z',
  created_at: '2026-10-01T09:14:01.207Z',
};

export const emailComplainedTrigger = createEmailitWebhookTrigger({
  name: 'email_complained',
  displayName: 'Email Complained',
  description:
    'Triggers immediately when a recipient reports an email as spam through their mailbox provider feedback loop.',
  aiDescription:
    'Fires via a signed Emailit webhook whenever a recipient marks an email as spam via a mailbox provider feedback loop (email.complained). Returns the event envelope along with the complained email object, complaint_type, and complained_at timestamp.',
  outputSchema: emailitSchemas.emailComplaintWebhookEvent,
  events: ['email.complained'],
  sampleData: {
    event_id: 'evt_2xGk9Qr3XdF7uT0vNoY5gAjE8cR',
    type: 'email.complained',
    object: sampleObject,
    data: { object: sampleObject },
  },
});
