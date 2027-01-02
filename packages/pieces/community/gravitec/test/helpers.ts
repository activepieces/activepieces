import { vi } from 'vitest';

export type ApiCall = { method: string; path: string; query: Record<string, string>; headers: Record<string, string>; body: unknown };
export type FakeReply = { status?: number; body: unknown };

export const APP_KEY = 'test-app-key';
export const APP_SECRET = 'test-app-secret';
export const BASIC_TOKEN = Buffer.from(`${APP_KEY}:${APP_SECRET}`).toString('base64');

export function stubApi(replies: Record<string, FakeReply | unknown | ((call: ApiCall) => unknown)>) {
  const calls: ApiCall[] = [];
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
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
        path: url.pathname.replace('/api/v3', ''),
        query: Object.fromEntries(url.searchParams),
        headers,
        body: init?.body === undefined || init.body === null ? undefined : JSON.parse(String(init.body)),
      };
      calls.push(call);
      const key = `${call.method} ${call.path}`;
      if (!(key in replies)) {
        throw new Error(`Unexpected request ${key}`);
      }
      const entry = replies[key];
      const reply = typeof entry === 'function' ? entry(call) : entry;
      const { status, body } = isReply(reply) ? { status: reply.status ?? 200, body: reply.body } : { status: 200, body: reply };
      return typeof body === 'string'
        ? new Response(body, { status, headers: { 'content-type': 'text/plain' } })
        : new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    })
  );
  return calls;
}

export function makeContext({ props = {} }: { props?: Record<string, unknown> }) {
  return { auth: { type: 'BASIC_AUTH', username: APP_KEY, password: APP_SECRET }, propsValue: props };
}

export function call({ fn, ctx }: { fn: unknown; ctx: unknown }): Promise<unknown> {
  if (typeof fn !== 'function') {
    throw new Error('not callable');
  }
  return fn(ctx);
}

function isReply(value: unknown): value is FakeReply {
  return typeof value === 'object' && value !== null && 'body' in value && Object.keys(value).every((key) => key === 'body' || key === 'status');
}
