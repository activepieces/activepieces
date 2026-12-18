import { emailitSchemas } from '../common/output-schemas';
import { createEmailitWebhookTrigger } from '../common/webhook';

const sampleObject = {
  id: 'em_2xGk7Lr3XcB8pQ1wYzK4dTfG9hJ',
  object: 'email',
  from: 'newsletter@acme.com',
  to: 'ada@example.com',
  subject: 'Your weekly digest',
  status: 'delivered',
  url: 'https://acme.com/pricing',
  meta: { campaign: 'weekly-digest' },
  created_at: '2026-10-01T09:14:01.207Z',
  updated_at: '2026-10-01T09:25:42.100Z',
};

export const emailClickedTrigger = createEmailitWebhookTrigger({
  name: 'email_clicked',
  displayName: 'Email Clicked',
  description:
    'Triggers immediately when a recipient clicks a tracked link inside an email sent through Emailit.',
  aiDescription:
    'Fires via a signed Emailit webhook whenever a recipient clicks a tracked link in an Emailit email (email.clicked). Returns the event envelope along with the email object, clicked URL, and custom metadata.',
  outputSchema: emailitSchemas.emailWebhookEvent,
  events: ['email.clicked'],
  sampleData: {
    event_id: 'evt_2xGl5Wx9DjL3aZ6bTuE1mGpK4iX',
    type: 'email.clicked',
    object: sampleObject,
    data: { object: sampleObject },
  },
});
