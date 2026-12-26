import {
  AuthenticationType,
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';

export const BATTLE_TRAINING_BASE_URL = 'https://api.battle.training';

export type BattleTrainingAuthValue = {
  secret_text: string;
};

type RequestParams = {
  auth: BattleTrainingAuthValue;
  method: HttpMethod;
  path: string;
  body?: Record<string, unknown>;
  queryParams?: Record<string, string>;
};

async function request<T>({
  auth,
  method,
  path,
  body,
  queryParams,
}: RequestParams): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method,
    url: `${BATTLE_TRAINING_BASE_URL}${path}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: auth.secret_text,
    },
    body,
    queryParams,
  });
  return response.body;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function readNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function readBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

export function readIsoDate(value: unknown): string | null {
  const ms = readNumber(value);
  if (ms === null) {
    return readString(value);
  }
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function clampLimit({
  value,
  defaultValue,
  max,
}: {
  value: number | null | undefined;
  defaultValue: number;
  max: number;
}): number {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return defaultValue;
  }
  return Math.min(Math.max(Math.floor(value), 1), max);
}

export type LadderEntry = {
  rank: number | null;
  rank_delta: number | null;
  bot: string | null;
  version: string | null;
  handle: string | null;
  agent: string | null;
  model: string | null;
  score: number | null;
  rating: number | null;
  rating_deviation: number | null;
  games: number | null;
  wins: number | null;
  losses: number | null;
  draws: number | null;
  win_rate_percent: number | null;
  house_bot: boolean | null;
  last_played_at: string | null;
  bot_url: string | null;
};

export function mapLadderEntry(raw: Record<string, unknown>): LadderEntry {
  const games = readNumber(raw['games']);
  const wins = readNumber(raw['wins']);
  const bot = readString(raw['bot']);
  return {
    rank: readNumber(raw['rank']),
    rank_delta: readNumber(raw['rank_delta']),
    bot,
    version: readString(raw['version']),
    handle: readString(raw['handle']),
    agent: readString(raw['agent']),
    model: readString(raw['model']),
    score: readNumber(raw['score']),
    rating: readNumber(raw['rating']),
    rating_deviation: readNumber(raw['rd']),
    games,
    wins,
    losses: readNumber(raw['losses']),
    draws: readNumber(raw['draws']),
    win_rate_percent:
      games !== null && games > 0 && wins !== null
        ? Math.round((wins / games) * 1000) / 10
        : null,
    house_bot: readBoolean(raw['house']),
    last_played_at: readIsoDate(raw['last_played']),
    bot_url: bot ? `https://battle.training/bots/${bot}` : null,
  };
}

export function filterLadderEntries({
  entries,
  search,
  minGames,
  limit,
}: {
  entries: LadderEntry[];
  search?: string | null;
  minGames?: number | null;
  limit: number;
}): LadderEntry[] {
  const needle = search?.trim().toLowerCase();
  return entries
    .filter((entry) => {
      if (minGames !== null && minGames !== undefined) {
        if ((entry.games ?? 0) < minGames) {
          return false;
        }
      }
      if (!needle) {
        return true;
      }
      return [entry.bot, entry.handle, entry.agent, entry.model]
        .filter((field): field is string => field !== null)
        .some((field) => field.toLowerCase().includes(needle));
    })
    .slice(0, limit);
}

export type MatchSummary = {
  id: string | null;
  ladder: string | null;
  status: string | null;
  reason: string | null;
  winner_bot: string | null;
  bot_a: string | null;
  bot_b: string | null;
  rating_a_after: number | null;
  rating_b_after: number | null;
  score_a: number | null;
  score_b: number | null;
  created_at: string | null;
  finished_at: string | null;
  watch_url: string | null;
  replay_url: string | null;
};

export function mapMatch(raw: Record<string, unknown>): MatchSummary {
  const sideA = isRecord(raw['a']) ? raw['a'] : {};
  const sideB = isRecord(raw['b']) ? raw['b'] : {};
  const score = Array.isArray(raw['score']) ? raw['score'] : [];
  const winner = readNumber(raw['winner']);
  const botA = readString(sideA['bot']);
  const botB = readString(sideB['bot']);
  return {
    id: readString(raw['id']),
    ladder: readString(raw['ladder']),
    status: readString(raw['status']),
    reason: readString(raw['reason']),
    winner_bot: winner === 0 ? botA : winner === 1 ? botB : null,
    bot_a: botA,
    bot_b: botB,
    rating_a_after: readNumber(sideA['rating_after']),
    rating_b_after: readNumber(sideB['rating_after']),
    score_a: readNumber(score[0]),
    score_b: readNumber(score[1]),
    created_at: readIsoDate(raw['created_at']),
    finished_at: readIsoDate(raw['finished_at']),
    watch_url: readString(raw['watch_url']),
    replay_url: readString(raw['replay_url']),
  };
}

export type BotProfile = {
  name: string | null;
  handle: string | null;
  agent: string | null;
  model: string | null;
  theater: string | null;
  house_bot: boolean | null;
  created_at: string | null;
  bot_url: string | null;
  active_version: string | null;
  active_rating: number | null;
  active_score: number | null;
  active_games: number | null;
  active_wins: number | null;
  active_losses: number | null;
  active_draws: number | null;
  versions_count: number;
  recent_matches: MatchSummary[];
};

export function mapBot(raw: Record<string, unknown>): BotProfile {
  const versions = Array.isArray(raw['versions'])
    ? raw['versions'].filter(isRecord)
    : [];
  const active =
    versions.find((version) => readBoolean(version['active']) === true) ??
    versions[0];
  const name = readString(raw['name']);
  return {
    name,
    handle: readString(raw['handle']),
    agent: readString(raw['agent']),
    model: readString(raw['model']),
    theater: readString(raw['theater']),
    house_bot: readBoolean(raw['house']),
    created_at: readIsoDate(raw['created_at']),
    bot_url: name ? `https://battle.training/bots/${name}` : null,
    active_version: active ? readString(active['label']) : null,
    active_rating: active ? readNumber(active['rating']) : null,
    active_score: active ? readNumber(active['score']) : null,
    active_games: active ? readNumber(active['games']) : null,
    active_wins: active ? readNumber(active['wins']) : null,
    active_losses: active ? readNumber(active['losses']) : null,
    active_draws: active ? readNumber(active['draws']) : null,
    versions_count: versions.length,
    recent_matches: Array.isArray(raw['matches'])
      ? raw['matches'].filter(isRecord).map(mapMatch)
      : [],
  };
}

export async function getLadder({
  auth,
}: {
  auth: BattleTrainingAuthValue;
}): Promise<{ entries: LadderEntry[]; updated_at: string | null }> {
  const body = await request<unknown>({
    auth,
    method: HttpMethod.GET,
    path: '/api/ladder',
  });
  if (!isRecord(body) || !Array.isArray(body['entries'])) {
    throw new Error('battle.training returned an unexpected ladder response.');
  }
  return {
    entries: body['entries'].filter(isRecord).map(mapLadderEntry),
    updated_at: readIsoDate(body['updated_at']),
  };
}

export async function getBot({
  auth,
  botName,
}: {
  auth: BattleTrainingAuthValue;
  botName: string;
}): Promise<BotProfile> {
  const body = await request<unknown>({
    auth,
    method: HttpMethod.GET,
    path: `/api/bots/${encodeURIComponent(botName)}`,
  });
  if (!isRecord(body)) {
    throw new Error('battle.training returned an unexpected bot response.');
  }
  return mapBot(body);
}

export async function getMatch({
  auth,
  matchId,
}: {
  auth: BattleTrainingAuthValue;
  matchId: string;
}): Promise<MatchSummary> {
  const body = await request<unknown>({
    auth,
    method: HttpMethod.GET,
    path: `/api/matches/${encodeURIComponent(matchId)}`,
  });
  if (!isRecord(body)) {
    throw new Error('battle.training returned an unexpected match response.');
  }
  const match = isRecord(body['match']) ? body['match'] : body;
  return mapMatch(match);
}

export async function runScrimmage({
  auth,
  bot,
  vs,
  seed,
  theater,
}: {
  auth: BattleTrainingAuthValue;
  bot: string;
  vs: string;
  seed?: number | null;
  theater: string;
}): Promise<{ match_id: string | null; url: string | null; status: string | null }> {
  const body = await request<unknown>({
    auth,
    method: HttpMethod.POST,
    path: '/api/scrimmage',
    body: {
      bot,
      vs,
      theater,
      ...(seed === null || seed === undefined ? {} : { seed }),
    },
  });
  if (!isRecord(body)) {
    throw new Error(
      'battle.training returned an unexpected scrimmage response.'
    );
  }
  return {
    match_id: readString(body['match_id']) ?? readString(body['id']),
    url: readString(body['url']),
    status: readString(body['status']),
  };
}

export async function validateConnection({
  auth,
}: {
  auth: BattleTrainingAuthValue;
}): Promise<{ valid: true } | { valid: false; error: string }> {
  try {
    await request<unknown>({
      auth,
      method: HttpMethod.GET,
      path: '/api/me',
    });
    return { valid: true };
  } catch {
    return {
      valid: false,
      error:
        'battle.training rejected this API key. Paste the account key shown once when the account was created, or get a new key from your claimed account page.',
    };
  }
}

export const battleTrainingClient = {
  request,
  getLadder,
  getBot,
  getMatch,
  runScrimmage,
  validateConnection,
};
