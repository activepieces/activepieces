import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const problemReportedTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'problem_reported',
  event: 'action.raised',
  displayName: 'Problem Reported',
  description: 'Triggers when someone reports a problem, or a failed check sheet raises a corrective action.',
  aiDescription: 'Fires when a corrective action is raised. One payload is one action with its priority, owner and due date.',
  sampleData: { eventId: 'evt_10', event: 'action.raised', ...quickSopSamples.correctiveAction },
  enrich: quickSopWebhook.findCorrectiveAction,
});
