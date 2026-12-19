import { vi } from 'vitest';

export type ApiCall = { method: string; origin: string; path: string; query: Record<string, string>; headers: Record<string, string>; body: unknown; redirect: string | undefined };
export type FakeReply = { status?: number; body: unknown };
export type Reply = FakeReply | ((call: ApiCall) => FakeReply);

export const TOKEN = 'test-api-token';

export function stubApi(replies: Record<string, Reply>) {
  const calls: ApiCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const headers: Record<string, string> = {};
      new Headers(init?.headers).forEach((value, key) => {
        headers[key] = value;
      });
      const call: ApiCall = {
        method: init?.method ?? 'GET',
        origin: url.origin,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        headers,
        redirect: init?.redirect,
        body: init?.body === undefined || init.body === null ? undefined : JSON.parse(String(init.body)),
      };
      calls.push(call);
      const key = `${call.method} ${call.path}`;
      const reply = replies[key];
      if (reply === undefined) {
        throw new Error(`Unexpected request ${key}`);
      }
      const { status = 200, body } = typeof reply === 'function' ? reply(call) : reply;
      return body === undefined
        ? new Response(null, { status })
        : new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    })
  );
  return calls;
}

export function makeStore() {
  const data = new Map<string, unknown>();
  return {
    data,
    get: vi.fn(async (key: string) => (data.has(key) ? data.get(key) : null)),
    put: vi.fn(async (key: string, value: unknown) => {
      data.set(key, value);
      return value;
    }),
    delete: vi.fn(async (key: string) => {
      data.delete(key);
    }),
  };
}

export function makeContext({ props = {}, extra = {} }: { props?: Record<string, unknown>; extra?: Record<string, unknown> }) {
  return { auth: { type: 'SECRET_TEXT', secret_text: TOKEN }, propsValue: props, store: makeStore(), ...extra };
}

export function call({ fn, ctx }: { fn: unknown; ctx: unknown }): Promise<unknown> {
  if (typeof fn !== 'function') {
    throw new Error('not callable');
  }
  return fn(ctx);
}

export function page({ rows, current = 1, last = 1 }: { rows: Record<string, unknown>[]; current?: number; last?: number }) {
  return { current_page: current, data: rows, last_page: last, per_page: 12, total: rows.length };
}
