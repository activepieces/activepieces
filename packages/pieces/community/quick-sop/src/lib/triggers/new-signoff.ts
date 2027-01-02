import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const newSignoffTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'new_signoff',
  event: 'signoff.created',
  displayName: 'New SOP Sign-Off',
  description: 'Triggers when someone reads and signs an SOP.',
  aiDescription: 'Fires each time a person reads and signs an SOP. One payload is one sign-off with the person, SOP and version.',
  sampleData: {
    eventId: 'evt_1',
    event: 'signoff.created',
    createdAt: '2026-12-13T10:20:00.000Z',
    ...quickSopSamples.base,
    personId: 'm3',
    personName: 'Chen Wei',
    sopId: 'd1',
    sopTitle: 'Forklift pre-start',
    version: '2.1',
  },
});
