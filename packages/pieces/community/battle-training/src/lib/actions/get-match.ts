import { createAction, Property } from '@activepieces/pieces-framework';
import { battleTrainingAuth } from '../auth';
import { battleTrainingClient } from '../common/client';
import { matchFields } from './get-bot';

export const getMatchAction = createAction({
  auth: battleTrainingAuth,
  name: 'get_match',
  classification: 'READ',
  displayName: 'Get Match',
  description:
    'Gets one battle.training set by match ID: both bots, the result, ratings after the set and replay links.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get a single battle.training set by its match ID (for example the ID returned by Run Scrimmage, or one from a bot\'s recent sets). Poll this until status is done after starting a scrimmage. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    match_id: Property.ShortText({
      displayName: 'Match ID',
      description:
        'The match ID, for example the value after match= in a watch link.',
      placeholder: 'm_0123456789ab',
      required: true,
    }),
  },
  outputSchema: {
    fields: matchFields(),
  },
  async run(context) {
    return battleTrainingClient.getMatch({
      auth: { secret_text: context.auth.secret_text },
      matchId: context.propsValue.match_id.trim(),
    });
  },
});
