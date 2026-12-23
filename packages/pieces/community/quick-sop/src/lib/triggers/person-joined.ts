import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const personJoinedTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'person_joined',
  event: 'person.joined',
  displayName: 'Person Joined',
  description: 'Triggers when an invited person joins the workspace.',
  aiDescription: 'Fires when an invited person joins the workspace. One payload is one person.',
  sampleData: {
    eventId: 'evt_12',
    event: 'person.joined',
    createdAt: '2026-12-10T22:00:00.000Z',
    ...quickSopSamples.base,
    actorId: 'm5',
    actorName: 'Sam Okafor',
    personId: 'm5',
    personName: 'Sam Okafor',
  },
});
