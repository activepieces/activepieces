import { emailitSchemas } from '../common/output-schemas';
import { createEmailitWebhookTrigger } from '../common/webhook';

const sampleObject = {
  id: 'em_2xGk9Ms4YdC9qR2xZaL5eUgH0iK',
  object: 'email',
  from: 'customer@example.org',
  to: 'support@inbound.acme.com',
  subject: 'Re: Question about invoice #1042',
  created_at: '2026-10-01T11:05:22.410Z',
};

export const inboundEmailReceivedTrigger = createEmailitWebhookTrigger({
  name: 'inbound_email_received',
  displayName: 'Inbound Email Received',
  description:
    'Triggers immediately when an inbound email arrives on your configured Emailit inbound subdomain. Follow up with Get Email to read the full body and attachments.',
  aiDescription:
    'Fires via a signed Emailit webhook whenever an inbound email arrives on an Emailit inbound subdomain (email.received). Returns the email ID, sender, recipient, subject, and timestamp; pass the email ID to Get Email to read the body and attachment metadata.',
  outputSchema: emailitSchemas.emailWebhookEvent,
  events: ['email.received'],
  sampleData: {
    event_id: 'evt_2xGl0Rs4YeG8vU1wOpZ6hBkF9dS',
    type: 'email.received',
    object: sampleObject,
    data: { object: sampleObject },
  },
});
