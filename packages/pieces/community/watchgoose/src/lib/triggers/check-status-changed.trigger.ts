import {
  DedupeStrategy,
  HttpMethod,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common';
import {
  AppConnectionValueForAuthProperty,
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { watchgooseAuth } from '../..';
import { checkDropdownProp, watchgooseRequest } from '../common/client';

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof watchgooseAuth>,
  { checkId: string }
> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue, lastFetchEpochMS }) => {
    const qs = lastFetchEpochMS > 0 ? { start: String(Math.floor(lastFetchEpochMS / 1000)) } : undefined;
    const res = await watchgooseRequest<{ flips: WatchgooseFlip[] }>({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/checks/${encodeURIComponent(propsValue.checkId)}/flips/`,
      queryParams: qs,
    });
    return (res.flips ?? []).map((flip) => ({
      epochMilliSeconds: Date.parse(flip.timestamp),
      data: {
        checkId: propsValue.checkId,
        timestamp: flip.timestamp,
        up: String(flip.up) === '1',
        status: String(flip.up) === '1' ? 'up' : 'down',
      },
    }));
  },
};

export const checkStatusChanged = createTrigger({
  auth: watchgooseAuth,
  name: 'check_status_changed',
  displayName: 'Check Status Changed',
  description: 'Triggers when a Watchgoose check flips between up and down.',
  props: {
    checkId: checkDropdownProp,
  },
  sampleData: {
    checkId: '00000000-0000-0000-0000-000000000000',
    timestamp: '2026-12-10T10:00:00+00:00',
    up: false,
    status: 'down',
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    return await pollingHelper.test(polling, context);
  },
  async onEnable(context) {
    await pollingHelper.onEnable(polling, context);
  },
  async onDisable(context) {
    await pollingHelper.onDisable(polling, context);
  },
  async run(context) {
    return await pollingHelper.poll(polling, context);
  },
});

interface WatchgooseFlip {
  timestamp: string;
  up: string | number;
}
