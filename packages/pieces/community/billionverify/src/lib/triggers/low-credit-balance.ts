import { HttpMethod } from '@activepieces/pieces-common';
import {
  createTrigger,
  Property,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { billionverifyAuth } from '../auth';
import { billionverifyApi, CreditBalance } from '../common/client';

const LAST_ALERT_KEY = 'billionverify_low_balance_alert';

// `credits_added` only changes when credits are added, so this key changes once
// per top-up: the trigger fires once per drop below the threshold.
function alertKey(credits: CreditBalance): string {
  return `${credits.account_id}:${credits.credits_added}`;
}

export const lowCreditBalanceTrigger = createTrigger({
  auth: billionverifyAuth,
  name: 'low_credit_balance',
  classification: 'READ',
  displayName: 'Low Credit Balance',
  description:
    'Triggers when the credit balance drops below the threshold you set. Fires again only after credits are added and the balance drops below it again.',
  aiMetadata: {
    description:
      'Fires when the BillionVerify credit balance is below the chosen threshold, once per top-up cycle, with the current balance and totals consumed and added.',
  },
  props: {
    threshold: Property.Number({
      displayName: 'Threshold',
      description: 'Trigger when the balance is below this many credits, e.g. 1000.',
      required: true,
    }),
  },
  sampleData: {
    account_id: 'abc123',
    api_key_id: 'key_xyz',
    api_key_name: 'Default API Key',
    credits_balance: 750,
    credits_consumed: 9250,
    credits_added: 10000,
    last_updated: '2026-02-04T10:30:00Z',
  },
  type: TriggerStrategy.POLLING,
  async onEnable(context) {
    // Keep the last alert on a republish, so an unchanged low balance does not fire again.
    if (context.isRepublish) {
      return;
    }
    await context.store.delete(LAST_ALERT_KEY);
  },
  async onDisable(context) {
    if (context.isRepublish) {
      return;
    }
    await context.store.delete(LAST_ALERT_KEY);
  },
  async test(context) {
    const credits = await billionverifyApi.send<CreditBalance>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/v1/credits',
    });
    return [credits];
  },
  async run(context) {
    const credits = await billionverifyApi.send<CreditBalance>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/v1/credits',
    });
    if (credits.credits_balance >= context.propsValue.threshold) {
      return [];
    }
    const key = alertKey(credits);
    if ((await context.store.get<string>(LAST_ALERT_KEY)) === key) {
      return [];
    }
    await context.store.put(LAST_ALERT_KEY, key);
    return [credits];
  },
});
