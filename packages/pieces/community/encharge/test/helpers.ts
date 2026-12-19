import { vi } from 'vitest';

export type ApiCall = { method: string; host: string; path: string; query: Record<string, string>; headers: Record<string, string>; body: unknown };
export type FakeReply = { status?: number; body?: unknown };
export type Replies = Record<string, FakeReply | ((call: ApiCall) => FakeReply)>;

export const API_KEY = 'test-header.test-payload.test-signature';
export const WRITE_KEY = 'wk4TestWriteKey0123456789';

export function stubApi(replies: Replies) {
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
        host: url.host,
        path: url.host === 'ingest.encharge.io' ? 'ingest' : url.pathname.replace('/v1', ''),
        query: Object.fromEntries(url.searchParams),
        headers,
        body: init?.body === undefined || init.body === null ? undefined : JSON.parse(String(init.body)),
      };
      calls.push(call);
      const key = `${call.method} ${call.path}`;
      if (!(key in replies)) {
        throw new Error(`Unexpected request ${key}`);
      }
      const reply = replies[key];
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

export function makeAuth({ writeKey }: { writeKey?: string }) {
  return { type: 'CUSTOM_AUTH', props: { apiKey: API_KEY, writeKey } };
}

export function makeContext({ props = {}, extra = {}, writeKey }: { props?: Record<string, unknown>; extra?: Record<string, unknown>; writeKey?: string }) {
  return { auth: makeAuth({ writeKey }), propsValue: props, store: makeStore(), ...extra };
}

export function call({ fn, ctx }: { fn: unknown; ctx: unknown }): Promise<unknown> {
  if (typeof fn !== 'function') {
    throw new Error('not callable');
  }
  return fn(ctx);
}
