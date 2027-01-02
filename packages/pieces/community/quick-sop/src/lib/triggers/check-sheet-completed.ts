import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const checkSheetCompletedTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'check_sheet_completed',
  event: 'check_sheet.completed',
  displayName: 'Check Sheet Completed',
  description: 'Triggers when any check sheet is submitted, passed or failed.',
  aiDescription: 'Fires for every completed check sheet, pass or fail. One payload is one check sheet with its result.',
  sampleData: {
    eventId: 'evt_4',
    event: 'check_sheet.completed',
    ...quickSopSamples.checkSheet,
    result: 'pass',
    failedItems: '',
  },
  enrich: quickSopWebhook.findCheckSheet,
});
