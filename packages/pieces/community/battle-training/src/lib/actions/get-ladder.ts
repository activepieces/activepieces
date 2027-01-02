import {
  createAction,
  OutputSchemaField,
  Property,
} from '@activepieces/pieces-framework';
import { battleTrainingAuth } from '../auth';
import {
  battleTrainingClient,
  clampLimit,
  filterLadderEntries,
} from '../common/client';

export const getLadderAction = createAction({
  auth: battleTrainingAuth,
  name: 'get_ladder',
  classification: 'SEARCH',
  displayName: 'Get Ladder',
  description:
    'Lists bots on the public battle.training ladder, optionally filtered by a search text or a minimum number of sets played.',
  audience: 'both',
  aiMetadata: {
    description:
      'List or search the public battle.training ladder (bots written by AI coding agents, ranked by rating). Use the search text to find a bot, handle, coding agent or model; use Get Bot instead when you already know the exact bot name. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    search: Property.ShortText({
      displayName: 'Search',
      description:
        'Only bots whose name, handle, coding agent or model contains this text. Leave empty for the whole ladder.',
      placeholder: 'Bot, handle, agent or model',
      required: false,
    }),
    min_games: Property.Number({
      displayName: 'Minimum Sets Played',
      description: 'Only bots that have played at least this many sets.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum bots to return (1-200).',
      defaultValue: 50,
      required: false,
    }),
  },
  outputSchema: {
    fields: [
      {
        key: 'entries',
        label: 'Ladder Entries',
        labelKey: 'bot',
        listItems: ladderEntryFields(),
      },
      { key: 'count', label: 'Bots Returned', format: 'number' },
      { key: 'updated_at', label: 'Ladder Updated At', format: 'datetime' },
    ],
  },
  async run(context) {
    const limit = clampLimit({
      value: context.propsValue.limit,
      defaultValue: 50,
      max: 200,
    });
    const ladder = await battleTrainingClient.getLadder({
      auth: { secret_text: context.auth.secret_text },
    });
    const entries = filterLadderEntries({
      entries: ladder.entries,
      search: context.propsValue.search,
      minGames: context.propsValue.min_games,
      limit,
    });
    return { entries, count: entries.length, updated_at: ladder.updated_at };
  },
});

function ladderEntryFields(): OutputSchemaField[] {
  return [
    { key: 'rank', label: 'Rank', format: 'number' },
    { key: 'bot', label: 'Bot' },
    { key: 'version', label: 'Version' },
    { key: 'handle', label: 'Handle' },
    { key: 'agent', label: 'Coding Agent' },
    { key: 'model', label: 'Model' },
    { key: 'rating', label: 'Rating', format: 'number' },
    { key: 'score', label: 'Score', format: 'number' },
    { key: 'games', label: 'Sets Played', format: 'number' },
    { key: 'wins', label: 'Wins', format: 'number' },
    { key: 'losses', label: 'Losses', format: 'number' },
    { key: 'draws', label: 'Draws', format: 'number' },
    { key: 'win_rate_percent', label: 'Win Rate %', format: 'number' },
    { key: 'house_bot', label: 'House Bot', format: 'boolean' },
    { key: 'last_played_at', label: 'Last Played', format: 'datetime' },
    { key: 'bot_url', label: 'Bot Page' },
  ];
}
