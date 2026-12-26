import { vi } from 'vitest';

export type ApiCall = { method: string; url: string; path: string; query: Record<string, string>; headers: Record<string, string>; body: unknown };
export type FakeReply = { status?: number; body: unknown };

export const API_KEY = 'reap_test_key';

export function stubApi(replies: Record<string, FakeReply | unknown>) {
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
        url: url.toString(),
        path: url.pathname.replace('/api/v1/automation', ''),
        query: Object.fromEntries(url.searchParams),
        headers,
        body: readBody(init?.body),
      };
      calls.push(call);
      const key = `${call.method} ${call.path}`;
      if (!(key in replies)) {
        throw new Error(`Unexpected request ${key}`);
      }
      const found = replies[key];
      const reply = typeof found === 'function' ? found(call) : found;
      const { status, body } = isReply(reply) ? { status: reply.status ?? 200, body: reply.body } : { status: 200, body: reply };
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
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
  return { auth: { type: 'SECRET_TEXT', secret_text: API_KEY }, propsValue: props, store: makeStore(), ...extra };
}

export function call({ fn, ctx }: { fn: unknown; ctx: unknown }): Promise<unknown> {
  if (typeof fn !== 'function') {
    throw new Error('not callable');
  }
  return fn(ctx);
}

function readBody(body: unknown): unknown {
  if (body === undefined || body === null) {
    return undefined;
  }
  return Buffer.isBuffer(body) ? { bytes: body.length } : JSON.parse(String(body));
}

function isReply(value: unknown): value is FakeReply {
  return typeof value === 'object' && value !== null && 'body' in value && Object.keys(value).every((key) => key === 'body' || key === 'status');
}
