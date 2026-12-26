import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const licenceExpiringTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'licence_expiring',
  event: 'certificate.expiring',
  displayName: 'Licence Expiring Soon',
  description: "Triggers when someone's licence or certificate is 60, 30 or 7 days from expiring.",
  aiDescription: 'Fires 60, 30 and 7 days before a licence or certificate expires. One payload is one licence and its holder.',
  sampleData: { eventId: 'evt_8', event: 'certificate.expiring', ...quickSopSamples.licence },
});
