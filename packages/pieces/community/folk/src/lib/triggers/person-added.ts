import { createTrigger, MarkdownVariant, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { folkAuth } from '../common/auth';
import { folkProps } from '../common/props';
import { folkWebhook } from '../common/webhook';
import { folkOutputSchemas } from '../output-schemas';

export const personAdded = createTrigger({
  auth: folkAuth,
  name: 'person_added',
  classification: 'READ',
  displayName: 'Person Added',
  description: 'Fires when a person is created in Folk. For group changes, use Person Groups Updated.',
  aiMetadata: {
    description: 'Fires when a new person (contact) is created in the connected Folk workspace, optionally scoped to a single group. The event payload carries the new person ID and a URL to fetch their full details. Deliveries are signature-checked and retried deliveries are de-duplicated.',
  },
  props: {
    eventInfo: Property.MarkDown({
      value: 'This event has the person ID, not their details. Add a **Get Person** step after it to get the name and emails.',
      variant: MarkdownVariant.INFO,
    }),
    groupId: folkProps.group_id({ description: 'Only watch people in this group. Empty: all people.' }),
  },
  sampleData: {
    id: 'evt_6004f2ef-dcc3-4c56-a704-9326730ad100',
    type: 'person.created',
    createdAt: '2025-09-30T09:55:52.715Z',
    source:
      'https://api.folk.app/v1/webhooks/wbk_2f15ec4f-0f70-4884-a43d-1f88ef7a6665',
    data: {
      id: 'per_05837e2d-9bf7-4f17-8729-e95f1be4de67',
      url: 'https://api.folk.app/v1/people/per_05837e2d-9bf7-4f17-8729-e95f1be4de67',
    },
  },
  outputSchema: folkOutputSchemas.webhookEvent,
  type: TriggerStrategy.WEBHOOK,

  ...folkWebhook.handlers({ eventType: 'person.created', label: 'Person Added' }),
});
