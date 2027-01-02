import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const sopWaitingForApprovalTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'sop_waiting_for_approval',
  event: 'sop.submitted',
  displayName: 'SOP Waiting for Approval',
  description: 'Triggers when someone sends an SOP change for approval.',
  aiDescription: 'Fires when an SOP change is sent for approval. One payload is one waiting change with its note.',
  sampleData: {
    eventId: 'evt_6',
    event: 'sop.submitted',
    createdAt: '2026-12-12T15:00:00.000Z',
    ...quickSopSamples.base,
    sopId: 'd3',
    sopTitle: 'Allergen handling',
    revisionId: 'v9',
    version: '3.0',
    kind: 'major',
    changeNote: 'Added the new sesame labelling rule.',
  },
});
