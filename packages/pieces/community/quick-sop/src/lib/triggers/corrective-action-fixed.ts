import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const correctiveActionFixedTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'action_fixed',
  event: 'action.closed',
  displayName: 'Corrective Action Fixed',
  description: 'Triggers when a corrective action is marked fixed, with the note on what was done.',
  aiDescription: 'Fires when a corrective action is closed as fixed. One payload is one action with the fix note.',
  sampleData: {
    eventId: 'evt_11',
    event: 'action.closed',
    ...quickSopSamples.correctiveAction,
    actorId: 'm1',
    actorName: 'Aroha Ngata',
    status: 'done',
    closedAt: '2026-12-14T06:00:00.000Z',
    closeNote: 'Replaced the thermostat probe.',
  },
  enrich: quickSopWebhook.findCorrectiveAction,
});
