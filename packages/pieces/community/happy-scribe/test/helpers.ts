import { vi } from 'vitest';

export type ApiCall = { method: string; path: string; query: Record<string, string>; search: string; headers: Record<string, string>; body: unknown };
export type FakeReply = { status?: number; body: unknown };

export const API_KEY = 'test-api-key';

export function stubApi(replies: Record<string, FakeReply | unknown>) {
  const calls: ApiCall[] = [];
  const served: Record<string, number> = {};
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
        path: url.host === 'www.happyscribe.com' ? url.pathname.replace('/api/v1', '') : `${url.origin}${url.pathname}`,
        query: Object.fromEntries(url.searchParams),
        search: decodeURIComponent(url.search),
        headers,
        body: Buffer.isBuffer(init?.body)
          ? { bytes: init.body.length }
          : init?.body === undefined || init.body === null
            ? undefined
            : JSON.parse(String(init.body)),
      };
      calls.push(call);
      const key = `${call.method} ${call.path}`;
      if (!(key in replies)) {
        throw new Error(`Unexpected request ${key}`);
      }
      const listed = replies[key];
      const index = served[key] ?? 0;
      served[key] = index + 1;
      const reply = Array.isArray(listed) ? listed[Math.min(index, listed.length - 1)] : listed;
      const { status, body } = isReply(reply) ? { status: reply.status ?? 200, body: reply.body } : { status: 200, body: reply };
      return new Response(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body), { status });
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

export function makeFiles() {
  return { write: vi.fn(async ({ fileName, data }: { fileName: string; data: Buffer }) => `file://${fileName}#${data.length}`) };
}

export function makeContext({ props = {}, extra = {} }: { props?: Record<string, unknown>; extra?: Record<string, unknown> }) {
  return { auth: { type: 'SECRET_TEXT', secret_text: API_KEY }, propsValue: props, store: makeStore(), files: makeFiles(), ...extra };
}

export function call({ fn, ctx }: { fn: unknown; ctx: unknown }): Promise<unknown> {
  if (typeof fn !== 'function') {
    throw new Error('not callable');
  }
  return fn(ctx);
}

export function requests(calls: ApiCall[]): string[] {
  return calls.map((item) => `${item.method} ${item.path}`);
}

function isReply(value: unknown): value is FakeReply {
  return typeof value === 'object' && value !== null && 'body' in value && Object.keys(value).every((key) => key === 'body' || key === 'status');
}
