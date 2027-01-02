import { quickSopSamples } from '../common/samples';
import { quickSopWebhook } from '../common/webhook';

export const skillSignedOffTrigger = quickSopWebhook.createWebhookTrigger({
  name: 'skill_signed_off',
  event: 'competence.recorded',
  displayName: 'Skill Signed Off',
  description: 'Triggers when an assessor signs someone off as trained, competent or able to train others.',
  aiDescription: 'Fires when a skills matrix level is recorded for a person on an SOP. One payload is one assessment.',
  sampleData: {
    eventId: 'evt_7',
    event: 'competence.recorded',
    createdAt: '2026-12-11T14:00:00.000Z',
    ...quickSopSamples.base,
    actorId: 'm1',
    actorName: 'Aroha Ngata',
    sopId: 'd1',
    sopTitle: 'Fryer clean down',
    personId: 'm4',
    personName: 'Dana Patel',
    level: 'competent',
  },
});
