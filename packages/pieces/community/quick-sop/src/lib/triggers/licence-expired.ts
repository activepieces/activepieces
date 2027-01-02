import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const licenceExpiredTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'licence_expired',
  event: 'certificate.expired',
  displayName: 'Licence Expired',
  description: "Triggers when someone's licence or certificate expires (on the expiry day).",
  aiDescription: 'Fires on the day a licence or certificate expires. One payload is one licence and its holder.',
  sampleData: { eventId: 'evt_9', event: 'certificate.expired', ...quickSopSamples.licence, expiresOn: '2026-12-13' },
});
