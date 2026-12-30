import {
  AppConnectionType,
  createMockActionContext,
  createMockPollingTriggerContext,
  InputPropertyMap,
  StaticPropsValue,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { vi } from 'vitest';

const auth = {
  type: AppConnectionType.OAUTH2 as const,
  access_token: 'test-token',
  refresh_token: 'refresh',
  token_type: 'bearer',
  expires_in: 3600,
  claimed_at: 0,
  scope: '',
  client_id: 'client',
  client_secret: 'secret',
  redirect_url: 'https://example.com/redirect',
  token_url: 'https://api.pinterest.com/v5/oauth/token',
  data: {},
};

function mockPinterest(answer: (call: PinterestCall) => PinterestReply): PinterestCall[] {
  const calls: PinterestCall[] = [];
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const call = {
      method: init?.method ?? 'GET',
      path: url.pathname.replace('/v5', ''),
      query: Object.fromEntries(url.searchParams),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const { status = 200, body } = answer(call);
    return new Response(JSON.stringify(body), { status });
  });
  return calls;
}

function mockList({
  items,
  failOnPage,
  account,
}: {
  items: () => unknown[];
  failOnPage?: () => number | undefined;
  account?: () => PinterestReply;
}): PinterestCall[] {
  return mockPinterest(({ path, query }) => {
    if (account !== undefined && path === '/user_account') {
      return account();
    }
    const start = Number(query['bookmark'] ?? 0);
    const size = Number(query['page_size'] ?? 25);
    if (failOnPage?.() === start / size + 1) {
      return { status: 500, body: { code: 1, message: 'Something went wrong on our end.' } };
    }
    const all = items();
    const next = start + size;
    return {
      body: { items: all.slice(start, next), bookmark: next < all.length ? String(next) : null },
    };
  });
}

function memoryStore(initial: Record<string, unknown> = {}) {
  const data = new Map(Object.entries(initial).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    put: async <T>(key: string, value: T): Promise<T> => {
      data.set(key, JSON.stringify(value));
      return value;
    },
    get: async <T>(key: string): Promise<T | null> => {
      const raw = data.get(key);
      return raw === undefined ? null : JSON.parse(raw);
    },
    delete: async (key: string): Promise<void> => {
      data.delete(key);
    },
    read: (key: string): unknown => JSON.parse(data.get(key) ?? 'null'),
    snapshot: () => Object.fromEntries(data),
    size: (key: string) => Buffer.byteLength(data.get(key) ?? ''),
  };
}

function asPolling<T extends { type: TriggerStrategy }>(trigger: T): Extract<T, { type: TriggerStrategy.POLLING }> {
  if (!isPolling(trigger)) {
    throw new Error('expected a polling trigger');
  }
  return trigger;
}

function isPolling<T extends { type: TriggerStrategy }>(trigger: T): trigger is Extract<T, { type: TriggerStrategy.POLLING }> {
  return trigger.type === TriggerStrategy.POLLING;
}

function triggerContext<Props extends InputPropertyMap>({
  trigger: _trigger,
  propsValue,
  store,
  isRepublish,
}: {
  trigger: { props: Props };
  propsValue: StaticPropsValue<Props>;
  store: TestStore;
  isRepublish?: boolean;
}) {
  return {
    ...createMockPollingTriggerContext<Props>({ propsValue }),
    auth,
    store,
    files: createMockActionContext<Props>({ propsValue }).files,
    isRepublish,
  };
}

function actionContext<Props extends InputPropertyMap>({
  action: _action,
  propsValue,
}: {
  action: { props: Props };
  propsValue: StaticPropsValue<Props>;
}) {
  return { ...createMockActionContext<Props>({ propsValue }), auth };
}

function valuesOf({ items, key }: { items: unknown[]; key: string }): unknown[] {
  return items.map((item) => (typeof item === 'object' && item !== null ? Reflect.get(item, key) : undefined));
}

async function loadDropdown({
  dropdown,
  values = {},
  searchValue,
}: {
  dropdown: { options: unknown };
  values?: Record<string, unknown>;
  searchValue?: string;
}): Promise<unknown> {
  if (typeof dropdown.options !== 'function') {
    throw new Error('expected a dynamic dropdown');
  }
  return dropdown.options({ auth, ...values }, { searchValue });
}

export const pinterestTest = {
  auth,
  mockPinterest,
  mockList,
  memoryStore,
  asPolling,
  triggerContext,
  actionContext,
  valuesOf,
  loadDropdown,
};

export type PinterestCall = {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
};

export type PinterestReply = { status?: number; body: unknown };

export type TestStore = ReturnType<typeof memoryStore>;
