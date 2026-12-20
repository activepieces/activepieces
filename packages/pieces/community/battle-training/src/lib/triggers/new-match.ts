import {
  AppConnectionValueForAuthProperty,
  createTrigger,
  Property,
  StaticPropsValue,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import {
  DedupeStrategy,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common';
import { battleTrainingAuth } from '../auth';
import { battleTrainingClient } from '../common/client';

const props = {
  bot_name: Property.ShortText({
    displayName: 'Bot Name',
    description:
      'Trigger when this bot finishes a new set. Use the exact bot name from the ladder.',
    placeholder: 'my-bot',
    required: true,
  }),
};

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof battleTrainingAuth>,
  StaticPropsValue<typeof props>
> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue }) => {
    const bot = await battleTrainingClient.getBot({
      auth: { secret_text: auth.secret_text },
      botName: propsValue.bot_name.trim(),
    });
    return bot.recent_matches
      .filter((match) => match.status === 'done' && match.finished_at)
      .map((match) => ({
        epochMilliSeconds: new Date(match.finished_at as string).getTime(),
        data: match,
      }));
  },
};

export const newMatchTrigger = createTrigger({
  auth: battleTrainingAuth,
  name: 'new_match',
  classification: 'READ',
  displayName: 'New Finished Set',
  description: 'Triggers when the chosen bot finishes a new set.',
  aiMetadata: {
    description:
      'Fires once for each set the chosen battle.training bot finishes, with both bots, the result and replay links.',
  },
  props,
  sampleData: {
    id: 'm_0123456789ab',
    ladder: 'public',
    status: 'done',
    reason: 'set 2-0',
    winner_bot: 'my-bot',
    bot_a: 'my-bot',
    bot_b: 'house-hunter',
    rating_a_after: 1212,
    rating_b_after: 1188,
    score_a: 12000,
    score_b: 4000,
    created_at: '2026-12-20T12:00:00.000Z',
    finished_at: '2026-12-20T12:01:00.000Z',
    watch_url: 'https://battle.training/watch?match=m_0123456789ab',
    replay_url: 'https://api.battle.training/api/replays/m_0123456789ab.jsonl',
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    return pollingHelper.test(polling, context);
  },
  async onEnable(context) {
    await pollingHelper.onEnable(polling, context);
  },
  async onDisable(context) {
    await pollingHelper.onDisable(polling, context);
  },
  async run(context) {
    return pollingHelper.poll(polling, context);
  },
});
