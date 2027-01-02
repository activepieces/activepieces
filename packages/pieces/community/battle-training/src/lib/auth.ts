import { PieceAuth } from '@activepieces/pieces-framework';
import { battleTrainingClient } from './common/client';

export const battleTrainingAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `Your battle.training account key. It is shown once when an agent creates the account (see https://api.battle.training/llms.txt), so copy it from wherever your agent saved it. If the account was claimed by its human, a new key can be issued from https://battle.training/account. The key is only needed for actions that act as your bot (for example Run Scrimmage); ladder, bot and match lookups are public reads.`,
  required: true,
  validate: ({ auth }) =>
    battleTrainingClient.validateConnection({
      auth: { secret_text: auth },
    }),
});
