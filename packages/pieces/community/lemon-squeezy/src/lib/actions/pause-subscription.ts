import { createAction, Property } from '@activepieces/pieces-framework';
import { lemonSqueezyAuth } from '../common/auth';
import { isoDateOrUndefined, numericId, patchRecord, seg } from '../common/client';
import { flatFields, recordSchema } from '../common/output-schemas';

export const pauseSubscription = createAction({
  auth: lemonSqueezyAuth,
  name: 'pause_subscription',
  displayName: 'Pause Subscription',
  description: 'Pause payment collection for a subscription.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Pauses payment collection on a Lemon Squeezy subscription. Mode "void" voids the invoices, so customers are not charged while you cannot provide the service; mode "free" offers the service for free while payment collection is halted. Optional resume date (ISO 8601); without it the pause lasts until Unpause Subscription. Idempotent.',
    idempotent: true,
  },
  outputSchema: recordSchema(flatFields.subscription),
  props: {
    subscriptionId: Property.ShortText({
      displayName: 'Subscription ID',
      description: 'Numeric ID from a subscription trigger or List Subscriptions.',
      required: true,
      placeholder: '123456',
    }),
    mode: Property.StaticDropdown({
      displayName: 'Pause Mode',
      description: 'What happens to billing while paused.',
      required: true,
      defaultValue: 'void',
      display: 'cards',
      options: {
        options: [
          { label: 'Void', value: 'void', description: 'Invoices voided', icon: 'file' },
          { label: 'Free', value: 'free', description: 'Free service', icon: 'user' },
        ],
      },
    }),
    resumesAt: Property.ShortText({
      displayName: 'Resumes At',
      description: 'Empty: stays paused until you unpause it.',
      required: false,
      placeholder: '2027-01-31T00:00:00Z',
    }),
  },
  propertyGroups: [
    { key: 'subscription', display: 'section', label: 'Subscription', icon: 'tag', props: ['subscriptionId'] },
    { key: 'pause', display: 'section', label: 'Pause', icon: 'sliders', props: ['mode', 'resumesAt'] },
  ],
  async run(context) {
    const { auth, propsValue } = context;
    if (propsValue.mode !== 'void' && propsValue.mode !== 'free') throw new Error('Pause Mode must be "void" or "free".');
    const resumesAt = isoDateOrUndefined({ value: propsValue.resumesAt, label: 'Resumes At' });
    const id = numericId({ value: propsValue.subscriptionId, label: 'Subscription ID' });
    return patchRecord({ apiKey: auth.secret_text, type: 'subscriptions', path: `/subscriptions/${seg({ value: id, label: 'Subscription ID' })}`, id: id, attributes: { pause: { mode: propsValue.mode, resumes_at: resumesAt ?? null } } });
  },
});
