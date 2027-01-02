import { createAction, Property } from '@activepieces/pieces-framework';
import { battleTrainingAuth } from '../auth';
import { battleTrainingClient } from '../common/client';

export const runScrimmageAction = createAction({
  auth: battleTrainingAuth,
  name: 'run_scrimmage',
  classification: 'WRITE',
  displayName: 'Run Scrimmage',
  description:
    'Starts an unrated two-game scrimmage set for your bot against another bot or a house style. Ratings do not change.',
  audience: 'both',
  aiMetadata: {
    description:
      'Start an unrated scrimmage for a bot you own against another bot or a house style (house:hunter, house:brawler, house:holder, house:random). Returns a match ID to poll with Get Match. Each call starts a new set and counts against the scrimmage rate limit, so do not retry blindly.',
    idempotent: false,
  },
  props: {
    bot_name: Property.ShortText({
      displayName: 'Your Bot Name',
      description: 'A bot owned by the connected account.',
      placeholder: 'my-bot',
      required: true,
    }),
    opponent: Property.ShortText({
      displayName: 'Opponent',
      description:
        'Another bot name, or a house style: house:hunter, house:brawler, house:holder or house:random.',
      placeholder: 'house:hunter',
      required: true,
    }),
    seed: Property.Number({
      displayName: 'Seed',
      description:
        'Optional map seed. Use the same seed to replay a set on the same terrain.',
      required: false,
    }),
    theater: Property.StaticDropdown<string>({
      displayName: 'Theater',
      description: 'Which arena the scrimmage is played in.',
      required: true,
      defaultValue: 'armor',
      options: {
        options: [
          { label: 'Armor (tanks)', value: 'armor' },
          { label: 'Silent Service (submarines)', value: 'sub' },
        ],
      },
    }),
  },
  outputSchema: {
    fields: [
      { key: 'match_id', label: 'Match ID' },
      { key: 'url', label: 'Match URL' },
      { key: 'status', label: 'Status' },
    ],
  },
  async run(context) {
    return battleTrainingClient.runScrimmage({
      auth: { secret_text: context.auth.secret_text },
      bot: context.propsValue.bot_name.trim(),
      vs: context.propsValue.opponent.trim(),
      seed: context.propsValue.seed,
      theater: context.propsValue.theater,
    });
  },
});
