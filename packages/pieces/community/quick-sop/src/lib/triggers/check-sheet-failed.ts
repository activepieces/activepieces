import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const checkSheetFailedTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'check_sheet_failed',
  event: 'check_sheet.failed',
  displayName: 'Check Sheet Failed',
  description: 'Triggers when a check sheet is submitted with a failed item. Great for alerts in Slack, Teams or email.',
  aiDescription: 'Fires when a completed check sheet has one or more failed items. One payload is one check sheet with the failed items.',
  sampleData: { eventId: 'evt_3', event: 'check_sheet.failed', ...quickSopSamples.checkSheet },
  enrich: quickSopWebhook.findCheckSheet,
});
