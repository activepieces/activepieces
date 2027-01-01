import { Property } from '@activepieces/pieces-framework';
import { emailitSchemas } from '../common/output-schemas';
import { createEmailitWebhookTrigger } from '../common/webhook';

export const EMAILIT_PUBLIC_EVENT_OPTIONS = [
  // Email lifecycle
  { label: 'Email Accepted (email.accepted)', value: 'email.accepted' },
  { label: 'Email Scheduled (email.scheduled)', value: 'email.scheduled' },
  { label: 'Email Delivered (email.delivered)', value: 'email.delivered' },
  { label: 'Email Bounced (email.bounced)', value: 'email.bounced' },
  { label: 'Email Attempted (email.attempted)', value: 'email.attempted' },
  { label: 'Email Failed (email.failed)', value: 'email.failed' },
  { label: 'Email Rejected (email.rejected)', value: 'email.rejected' },
  { label: 'Email Opened (email.loaded)', value: 'email.loaded' },
  { label: 'Email Clicked (email.clicked)', value: 'email.clicked' },
  { label: 'Email Complained (email.complained)', value: 'email.complained' },
  { label: 'Inbound Email Received (email.received)', value: 'email.received' },
  { label: 'Email Suppressed (email.suppressed)', value: 'email.suppressed' },
  { label: 'Email Canceled (email.canceled)', value: 'email.canceled' },
  { label: 'Email Held (email.held)', value: 'email.held' },
  { label: 'Email Unsubscribed (email.unsubscribed)', value: 'email.unsubscribed' },
  { label: 'Email Resubscribed (email.resubscribed)', value: 'email.resubscribed' },
  // Contacts, audiences, subscribers & segments
  { label: 'Contact Created (contact.created)', value: 'contact.created' },
  { label: 'Contact Updated (contact.updated)', value: 'contact.updated' },
  { label: 'Contact Deleted (contact.deleted)', value: 'contact.deleted' },
  { label: 'Audience Created (audience.created)', value: 'audience.created' },
  { label: 'Audience Updated (audience.updated)', value: 'audience.updated' },
  { label: 'Audience Deleted (audience.deleted)', value: 'audience.deleted' },
  { label: 'Subscriber Created (subscriber.created)', value: 'subscriber.created' },
  { label: 'Subscriber Updated (subscriber.updated)', value: 'subscriber.updated' },
  { label: 'Subscriber Resubscribed (subscriber.resubscribed)', value: 'subscriber.resubscribed' },
  { label: 'Subscriber Deleted (subscriber.deleted)', value: 'subscriber.deleted' },
  { label: 'Segment Contact Added (segment.contact_added)', value: 'segment.contact_added' },
  { label: 'Segment Contact Removed (segment.contact_removed)', value: 'segment.contact_removed' },
  // Campaigns & forms
  { label: 'Campaign Created (campaign.created)', value: 'campaign.created' },
  { label: 'Campaign Updated (campaign.updated)', value: 'campaign.updated' },
  { label: 'Campaign Deleted (campaign.deleted)', value: 'campaign.deleted' },
  { label: 'Campaign Scheduled (campaign.scheduled)', value: 'campaign.scheduled' },
  { label: 'Campaign Queued (campaign.queued)', value: 'campaign.queued' },
  { label: 'Campaign Sending (campaign.sending)', value: 'campaign.sending' },
  { label: 'Campaign Testing (campaign.testing)', value: 'campaign.testing' },
  { label: 'Campaign Sent (campaign.sent)', value: 'campaign.sent' },
  { label: 'Campaign Canceled (campaign.canceled)', value: 'campaign.canceled' },
  { label: 'Campaign Archived (campaign.archived)', value: 'campaign.archived' },
  { label: 'Form Submitted (form.submitted)', value: 'form.submitted' },
  // Domains, templates, suppressions & verifications
  { label: 'Domain Created (domain.created)', value: 'domain.created' },
  { label: 'Domain Updated (domain.updated)', value: 'domain.updated' },
  { label: 'Domain Deleted (domain.deleted)', value: 'domain.deleted' },
  { label: 'Template Created (template.created)', value: 'template.created' },
  { label: 'Template Updated (template.updated)', value: 'template.updated' },
  { label: 'Template Deleted (template.deleted)', value: 'template.deleted' },
  { label: 'Suppression Created (suppression.created)', value: 'suppression.created' },
  { label: 'Suppression Updated (suppression.updated)', value: 'suppression.updated' },
  { label: 'Suppression Deleted (suppression.deleted)', value: 'suppression.deleted' },
  { label: 'Email Verification Created (email_verification.created)', value: 'email_verification.created' },
  { label: 'Email Verification Updated (email_verification.updated)', value: 'email_verification.updated' },
  { label: 'Verification List Created (email_verification_list.created)', value: 'email_verification_list.created' },
  { label: 'Verification List Updated (email_verification_list.updated)', value: 'email_verification_list.updated' },
  // eCommerce (Pro+)
  { label: 'Order Placed (order.placed)', value: 'order.placed' },
  { label: 'Order Updated (order.updated)', value: 'order.updated' },
  { label: 'Cart Updated (cart.updated)', value: 'cart.updated' },
  { label: 'Cart Abandoned (cart.abandoned)', value: 'cart.abandoned' },
  { label: 'Product Viewed (product.viewed)', value: 'product.viewed' },
];

function parseCustomEvents(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  return raw
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

const sampleObject = {
  id: 'cmp_2xGk7Lr3XcB8pQ1wYzK4dTfG9hJ',
  object: 'campaign',
  name: 'October Launch',
  status: 'sent',
  sent_at: '2026-10-01T14:00:00.000Z',
};

export const watchEventTrigger = createEmailitWebhookTrigger({
  name: 'watch_event',
  displayName: 'Watch Emailit Event',
  description:
    'Triggers immediately on any selected Emailit system, campaign, segment, eCommerce, custom (c:), or workspace (w:) webhook event.',
  aiDescription:
    'Universal signed webhook trigger that subscribes to any combination of Emailit system events (email, contact, audience, subscriber, segment, campaign, form, domain, template, suppression, verification, eCommerce) as well as custom (c:<name>) or workspace (w:<name>) events, or all workspace events.',
  outputSchema: emailitSchemas.genericWebhookEvent,
  events: [],
  props: {
    all_events: Property.Checkbox({
      displayName: 'All Events',
      description:
        'When enabled, subscribes the webhook to all standard Emailit events for your workspace (overrides selected event types).',
      required: false,
      defaultValue: false,
    }),
    events: Property.StaticMultiSelectDropdown({
      displayName: 'Event Types',
      description:
        'Select one or more Emailit system events to watch. Ignored when All Events is enabled.',
      required: false,
      options: {
        disabled: false,
        options: EMAILIT_PUBLIC_EVENT_OPTIONS,
      },
    }),
    custom_events: Property.ShortText({
      displayName: 'Custom or Workspace Event Types',
      description:
        'Optional comma-separated custom (c:<name>) or workspace (w:<name>) event types, e.g. c:order.completed, w:trial.started.',
      placeholder: 'c:order.completed, w:trial.started',
      required: false,
    }),
  },
  resolveSubscription(propsValue) {
    if (propsValue.all_events === true) {
      return { events: [], allEvents: true };
    }
    const selected = Array.isArray(propsValue.events)
      ? propsValue.events.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
      : [];
    const custom = parseCustomEvents(propsValue.custom_events);
    const merged = Array.from(new Set([...selected, ...custom]));
    if (merged.length === 0) {
      throw new Error('Select at least one Event Type, specify Custom Event Types, or enable All Events.');
    }
    return { events: merged, allEvents: false };
  },
  sampleData: {
    event_id: 'evt_2xGl7Yz1FlN5cB8dVwG3oIrM6kZ',
    type: 'campaign.sent',
    object: sampleObject,
    data: { object: sampleObject },
  },
});
