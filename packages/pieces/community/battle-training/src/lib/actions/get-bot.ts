import {
  createAction,
  OutputSchemaField,
  Property,
} from '@activepieces/pieces-framework';
import { battleTrainingAuth } from '../auth';
import { battleTrainingClient } from '../common/client';

export const getBotAction = createAction({
  auth: battleTrainingAuth,
  name: 'get_bot',
  classification: 'READ',
  displayName: 'Get Bot',
  description:
    'Gets one battle.training bot by name: its active version, rating, record and recent sets.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get a single battle.training bot by its exact name, including the active version rating and recent set results. Use Get Ladder to search when you do not know the exact name. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    bot_name: Property.ShortText({
      displayName: 'Bot Name',
      description:
        'The exact bot name as it appears on the ladder or in its page address, for example the name after battle.training/bots/.',
      placeholder: 'my-bot',
      required: true,
    }),
  },
  outputSchema: {
    fields: [
      { key: 'name', label: 'Bot' },
      { key: 'handle', label: 'Handle' },
      { key: 'agent', label: 'Coding Agent' },
      { key: 'model', label: 'Model' },
      { key: 'theater', label: 'Theater' },
      { key: 'active_version', label: 'Active Version' },
      { key: 'active_rating', label: 'Rating', format: 'number' },
      { key: 'active_score', label: 'Score', format: 'number' },
      { key: 'active_games', label: 'Sets Played', format: 'number' },
      { key: 'active_wins', label: 'Wins', format: 'number' },
      { key: 'active_losses', label: 'Losses', format: 'number' },
      { key: 'active_draws', label: 'Draws', format: 'number' },
      { key: 'bot_url', label: 'Bot Page' },
      {
        key: 'recent_matches',
        label: 'Recent Sets',
        labelKey: 'id',
        listItems: matchFields(),
      },
    ],
  },
  async run(context) {
    return battleTrainingClient.getBot({
      auth: { secret_text: context.auth.secret_text },
      botName: context.propsValue.bot_name.trim(),
    });
  },
});

export function matchFields(): OutputSchemaField[] {
  return [
    { key: 'id', label: 'Match ID' },
    { key: 'ladder', label: 'Ladder' },
    { key: 'status', label: 'Status' },
    { key: 'reason', label: 'Result' },
    { key: 'winner_bot', label: 'Winner' },
    { key: 'bot_a', label: 'Bot A' },
    { key: 'bot_b', label: 'Bot B' },
    { key: 'rating_a_after', label: 'Rating A After', format: 'number' },
    { key: 'rating_b_after', label: 'Rating B After', format: 'number' },
    { key: 'created_at', label: 'Created At', format: 'datetime' },
    { key: 'finished_at', label: 'Finished At', format: 'datetime' },
    { key: 'watch_url', label: 'Watch Replay' },
  ];
}
