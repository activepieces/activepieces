import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const sopPublishedTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'sop_published',
  event: 'sop.published',
  displayName: 'SOP Published',
  description: 'Triggers when a new version of an SOP goes live.',
  aiDescription: 'Fires when an SOP version is published. One payload is one SOP with its new version and whether it was a minor or major change.',
  sampleData: {
    eventId: 'evt_5',
    event: 'sop.published',
    createdAt: '2026-12-12T16:20:00.000Z',
    ...quickSopSamples.base,
    sopId: 'd3',
    sopTitle: 'Allergen handling',
    revisionId: 'v9',
    version: '3.0',
    kind: 'major',
  },
});
