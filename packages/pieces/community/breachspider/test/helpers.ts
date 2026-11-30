import { vi } from 'vitest';

export const API_KEY = 'bs_live_test_key';

export type SeenRequest = {
  url: string;
  method: string;
  path: string;
  headers: Headers;
  body: unknown;
};
export type FakeReply = { status?: number; body?: unknown };

export function stubFetch(
  respond: (request: SeenRequest, index: number) => FakeReply
): SeenRequest[] {
  const seen: SeenRequest[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const rawBody = typeof init?.body === 'string' ? init.body : null;
      const request: SeenRequest = {
        url,
        method: (init?.method ?? 'GET').toUpperCase(),
        path: new URL(url).pathname,
        headers: new Headers(init?.headers),
        body: rawBody ? JSON.parse(rawBody) : null,
      };
      seen.push(request);
      const reply = respond(request, seen.length - 1);
      return new Response(JSON.stringify(reply.body ?? {}), {
        status: reply.status ?? 200,
        headers: { 'content-type': 'application/json' },
      });
    })
  );
  return seen;
}

export function context(propsValue: Record<string, unknown>): never {
  return Object.assign(Object.create(null), {
    auth: { type: 'SECRET_TEXT', secret_text: API_KEY },
    propsValue,
    files: {},
  }) as never;
}

export function envelope(data: unknown): unknown {
  return { api: { version: '1.0.0', request_id: 'bs-req-test' }, data };
}
