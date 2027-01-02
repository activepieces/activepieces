import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const trainingOverdueTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'training_overdue',
  event: 'training.overdue',
  displayName: 'Training Overdue',
  description: 'Triggers when someone misses the due date to read and sign an SOP.',
  aiDescription: 'Fires once when a person passes the due date for an SOP they were asked to read and sign. One payload is one person and SOP.',
  sampleData: {
    eventId: 'evt_2',
    event: 'training.overdue',
    createdAt: '2026-12-21T00:00:00.000Z',
    ...quickSopSamples.base,
    actorId: 'system',
    actorName: null,
    sopId: 'd2',
    sopTitle: 'Chemical handling and SDS',
    personId: 'm4',
    personName: 'Dana Patel',
    version: '1.0',
    dueAt: '2026-12-20T00:00:00.000Z',
    signedVersion: null,
  },
});
