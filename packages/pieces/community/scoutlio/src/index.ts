import { createPiece, createAction, createTrigger, PieceAuth, PieceCategory, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { AuthenticationType, createCustomApiCallAction, DedupeStrategy, httpClient, HttpMethod, Polling, pollingHelper } from '@activepieces/pieces-common';

const API = 'https://scoutlio.com/api/v1';

const scoutlioAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description:
    'Create a key on your Scoutlio Account page (https://scoutlio.com/en/account#keys). It is shown once.',
  required: true,
  validate: async ({ auth }) => {
    try {
      await callScoutlio(auth, HttpMethod.GET, '/me');
      return { valid: true };
    } catch {
      return { valid: false, error: 'Scoutlio did not accept this API key.' };
    }
  },
});

// The connection value is a plain string in validate() and { secret_text } in actions and triggers.
function keyOf(auth: unknown): string {
  return typeof auth === 'string' ? auth : (auth as { secret_text: string }).secret_text;
}

async function callScoutlio<T = any>(
  auth: unknown,
  method: HttpMethod,
  path: string,
  body?: Record<string, unknown>,
  query?: Record<string, string>
): Promise<T> {
  const res = await httpClient.sendRequest<T>({
    method,
    url: `${API}${path}`,
    authentication: { type: AuthenticationType.BEARER_TOKEN, token: keyOf(auth) },
    body,
    queryParams: query,
  });
  return res.body;
}

interface Change {
  id: number;
  at: string;
  summary: string | null;
  added: number;
  removed: number;
  added_text: string;
  removed_text: string;
  web_url: string;
  monitor: { id: number; name: string; url: string; mode: string };
}

function flattenChange(c: Change) {
  return {
    id: c.id,
    detected_at: c.at,
    summary: c.summary,
    added_text: c.added_text,
    removed_text: c.removed_text,
    added_lines: c.added,
    removed_lines: c.removed,
    monitor_id: c.monitor.id,
    monitor_name: c.monitor.name,
    page_url: c.monitor.url,
    mode: c.monitor.mode,
    scoutlio_url: c.web_url,
  };
}

const listChanges = async (auth: unknown, monitorId: number | undefined, limit: number) => {
  const path = monitorId ? `/monitors/${monitorId}/changes` : '/changes';
  const { changes } = await callScoutlio<{ changes: Change[] }>(auth, HttpMethod.GET, path, undefined, {
    details: '1',
    limit: String(limit),
  });
  return changes;
};

const monitorDropdown = (required: boolean, description: string) =>
  Property.Dropdown({
    auth: scoutlioAuth,
    displayName: 'Monitor',
    description,
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Connect your Scoutlio account first' };
      }
      const { monitors } = await callScoutlio<{ monitors: { id: number; name: string; url: string }[] }>(
        auth,
        HttpMethod.GET,
        '/monitors'
      );
      return {
        disabled: false,
        options: monitors.map((m) => ({ label: m.name || m.url, value: m.id })),
      };
    },
  });

const INTERVALS = [
  { label: 'Every 5 minutes', value: 5 },
  { label: 'Every 10 minutes', value: 10 },
  { label: 'Every 15 minutes', value: 15 },
  { label: 'Every 30 minutes', value: 30 },
  { label: 'Hourly', value: 60 },
  { label: 'Every 6 hours', value: 360 },
  { label: 'Every 12 hours', value: 720 },
  { label: 'Daily', value: 1440 },
];

const SAMPLE_CHANGE = {
  id: 1234,
  detected_at: '2026-12-12T08:00:00.000Z',
  summary: 'Two new apartments under 1,500 EUR were listed.',
  added_text: '2-room flat, Neukölln, 1,390 EUR\nStudio, Wedding, 980 EUR',
  removed_text: '3-room flat, Mitte, 2,100 EUR',
  added_lines: 2,
  removed_lines: 1,
  monitor_id: 5,
  monitor_name: 'Apartments in Berlin',
  page_url: 'https://example.com/rentals?city=berlin',
  mode: 'text',
  scoutlio_url: 'https://scoutlio.com/en/monitors/5',
};

type Props = { monitorId?: number };

// Newest first from the API; LAST_ITEM keeps the newest id and returns only newer ones.
const changePolling: Polling<any, Props> = {
  strategy: DedupeStrategy.LAST_ITEM,
  items: async ({ auth, propsValue }) => {
    const changes = await listChanges(auth, propsValue.monitorId, 50);
    return changes.map((c) => ({ id: c.id, data: flattenChange(c) }));
  },
};

const newChange = createTrigger({
  auth: scoutlioAuth,
  name: 'new_change',
  displayName: 'New Change Detected',
  description:
    'Triggers when Scoutlio detects a change on a page you watch: added or removed text, or a new price.',
  props: {
    monitorId: monitorDropdown(false, 'Leave empty to trigger on changes of all your monitors.'),
  },
  type: TriggerStrategy.POLLING,
  sampleData: SAMPLE_CHANGE,
  async onEnable(context) {
    await pollingHelper.onEnable(changePolling, {
      auth: context.auth,
      store: context.store,
      propsValue: context.propsValue,
    });
  },
  async onDisable(context) {
    await pollingHelper.onDisable(changePolling, {
      auth: context.auth,
      store: context.store,
      propsValue: context.propsValue,
    });
  },
  async test(context) {
    return pollingHelper.test(changePolling, context);
  },
  async run(context) {
    return pollingHelper.poll(changePolling, context);
  },
});

const watchPage = createAction({
  auth: scoutlioAuth,
  name: 'watch_page',
  displayName: 'Watch a Page',
  description:
    'Start watching a web page. Scoutlio checks it right away and then on the chosen interval.',
  props: {
    url: Property.ShortText({
      displayName: 'Page URL',
      description: 'For example a search results page with your filters applied.',
      required: true,
    }),
    name: Property.ShortText({ displayName: 'Name', description: 'Defaults to the page title.', required: false }),
    interval: Property.StaticDropdown({
      displayName: 'Check Interval',
      description: 'Your plan decides which intervals are allowed (Free: daily).',
      required: true,
      defaultValue: 1440,
      options: { disabled: false, options: INTERVALS },
    }),
    mode: Property.StaticDropdown({
      displayName: 'What to Watch',
      required: false,
      defaultValue: 'text',
      options: {
        disabled: false,
        options: [
          { label: 'Text (added and removed lines)', value: 'text' },
          { label: 'Price', value: 'price' },
        ],
      },
    }),
    selector: Property.ShortText({
      displayName: 'Page Part (CSS Selector)',
      description: 'Watch only this part of the page, e.g. #results.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = { url: propsValue.url, interval: propsValue.interval };
    if (propsValue.name) body['name'] = propsValue.name;
    if (propsValue.mode) body['mode'] = propsValue.mode;
    if (propsValue.selector) body['selector'] = propsValue.selector;
    return callScoutlio(auth, HttpMethod.POST, '/monitors', body);
  },
});

const checkPage = createAction({
  auth: scoutlioAuth,
  name: 'check_page_now',
  displayName: 'Check a Page Now',
  description: 'Check a watched page immediately and tell whether it changed (at most 10 manual checks per 10 minutes).',
  props: {
    monitorId: monitorDropdown(true, 'The page to check.'),
  },
  async run({ auth, propsValue }) {
    return callScoutlio(auth, HttpMethod.POST, `/monitors/${propsValue.monitorId}/check`);
  },
});

const listMonitors = createAction({
  auth: scoutlioAuth,
  name: 'list_monitors',
  displayName: 'List Monitors',
  description: 'List the pages you watch, newest first, with status, last check and current price.',
  props: {},
  async run({ auth }) {
    const { monitors } = await callScoutlio<{ monitors: unknown[] }>(auth, HttpMethod.GET, '/monitors');
    return monitors;
  },
});

const getChanges = createAction({
  auth: scoutlioAuth,
  name: 'get_recent_changes',
  displayName: 'Get Recent Changes',
  description: 'Get the latest detected changes with the added and removed text, newest first.',
  props: {
    monitorId: monitorDropdown(false, 'Leave empty for changes of all your monitors.'),
    limit: Property.Number({ displayName: 'Limit', description: '1 to 100.', required: false, defaultValue: 10 }),
  },
  async run({ auth, propsValue }) {
    const limit = Math.min(100, Math.max(1, Number(propsValue.limit) || 10));
    const changes = await listChanges(auth, propsValue.monitorId, limit);
    return changes.map(flattenChange);
  },
});

const stopWatching = createAction({
  auth: scoutlioAuth,
  name: 'stop_watching',
  displayName: 'Stop Watching a Page',
  description: 'Delete a monitor and its history.',
  props: {
    monitorId: monitorDropdown(true, 'The monitor to delete.'),
  },
  async run({ auth, propsValue }) {
    return callScoutlio(auth, HttpMethod.DELETE, `/monitors/${propsValue.monitorId}`);
  },
});

export const scoutlio = createPiece({
  displayName: 'Scoutlio',
  description: 'Website change monitoring: alerts when a page’s text or price changes.',
  auth: scoutlioAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/scoutlio.png',
  categories: [PieceCategory.PRODUCTIVITY],
  authors: ['onkostal-alza'],
  actions: [
    watchPage,
    checkPage,
    listMonitors,
    getChanges,
    stopWatching,
    createCustomApiCallAction({
      auth: scoutlioAuth,
      baseUrl: () => API,
      authMapping: async (auth) => ({ Authorization: `Bearer ${keyOf(auth)}` }),
    }),
  ],
  triggers: [newChange],
});
