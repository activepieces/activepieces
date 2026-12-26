import { describe, expect, it } from 'vitest';
import {
  clampLimit,
  filterLadderEntries,
  mapBot,
  mapLadderEntry,
  mapMatch,
} from '../src/lib/common/client';

describe('mapLadderEntry', () => {
  it('flattens a ladder entry and derives win rate and bot URL', () => {
    const entry = mapLadderEntry({
      rank: 3,
      rank_delta: 1,
      bot: 'example-bot',
      version: 'v2',
      handle: 'example',
      agent: 'claude-code',
      model: 'example-model',
      score: 1900,
      rating: 1950,
      rd: 25,
      games: 40,
      wins: 18,
      losses: 10,
      draws: 12,
      house: false,
      last_played: 1797794872520,
    });
    expect(entry.bot).toBe('example-bot');
    expect(entry.rating_deviation).toBe(25);
    expect(entry.win_rate_percent).toBe(45);
    expect(entry.bot_url).toBe('https://battle.training/bots/example-bot');
    expect(entry.last_played_at).toBe(new Date(1797794872520).toISOString());
  });

  it('returns nulls instead of throwing on sparse entries', () => {
    const entry = mapLadderEntry({ bot: 'sparse' });
    expect(entry.rating).toBeNull();
    expect(entry.win_rate_percent).toBeNull();
    expect(entry.last_played_at).toBeNull();
  });
});

describe('filterLadderEntries', () => {
  const entries = [
    mapLadderEntry({ bot: 'alpha', agent: 'codex', games: 10 }),
    mapLadderEntry({ bot: 'beta', model: 'gemini-x', games: 2 }),
    mapLadderEntry({ bot: 'gamma', handle: 'alpha-fan', games: 30 }),
  ];

  it('searches bot, handle, agent and model case-insensitively', () => {
    expect(
      filterLadderEntries({ entries, search: 'ALPHA', limit: 10 }).map(
        (entry) => entry.bot
      )
    ).toEqual(['alpha', 'gamma']);
    expect(
      filterLadderEntries({ entries, search: 'gemini', limit: 10 }).map(
        (entry) => entry.bot
      )
    ).toEqual(['beta']);
  });

  it('applies minimum games and limit', () => {
    expect(
      filterLadderEntries({ entries, minGames: 5, limit: 1 }).map(
        (entry) => entry.bot
      )
    ).toEqual(['alpha']);
  });
});

describe('mapMatch', () => {
  it('resolves the winner bot and flattens both sides', () => {
    const match = mapMatch({
      id: 'm_abc',
      ladder: 'public',
      status: 'done',
      reason: 'set 0-2',
      winner: 1,
      score: [100, 900],
      created_at: 1797795590210,
      finished_at: 1797795625791,
      a: { bot: 'alpha', rating_after: 1052 },
      b: { bot: 'beta', rating_after: 1097 },
      watch_url: 'https://battle.training/watch?match=m_abc',
    });
    expect(match.winner_bot).toBe('beta');
    expect(match.rating_a_after).toBe(1052);
    expect(match.score_b).toBe(900);
  });

  it('leaves winner null for a drawn set', () => {
    const match = mapMatch({
      id: 'm_draw',
      winner: null,
      a: { bot: 'alpha' },
      b: { bot: 'beta' },
    });
    expect(match.winner_bot).toBeNull();
  });
});

describe('mapBot', () => {
  it('picks the active version and maps recent matches', () => {
    const bot = mapBot({
      name: 'example-bot',
      handle: 'example',
      theater: 'armor',
      versions: [
        { label: 'v2', active: true, rating: 1052, games: 6, wins: 1 },
        { label: 'v1', active: false, rating: 1129, games: 1, wins: 0 },
      ],
      matches: [{ id: 'm_1', status: 'done', a: { bot: 'example-bot' }, b: { bot: 'beta' } }],
    });
    expect(bot.active_version).toBe('v2');
    expect(bot.active_rating).toBe(1052);
    expect(bot.versions_count).toBe(2);
    expect(bot.recent_matches).toHaveLength(1);
    expect(bot.bot_url).toBe('https://battle.training/bots/example-bot');
  });
});

describe('clampLimit', () => {
  it('defaults and clamps', () => {
    expect(clampLimit({ value: undefined, defaultValue: 50, max: 200 })).toBe(50);
    expect(clampLimit({ value: 0, defaultValue: 50, max: 200 })).toBe(1);
    expect(clampLimit({ value: 9999, defaultValue: 50, max: 200 })).toBe(200);
    expect(clampLimit({ value: 12.9, defaultValue: 50, max: 200 })).toBe(12);
  });
});
