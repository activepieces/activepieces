import { vi } from 'vitest';
import * as client from '../src/lib/client';

export const API_KEY = 'test-key';

export type SeenRequest = { url: string; method: string; path: string; headers: Headers; body: unknown };
export type FakeReply = { status?: number; body?: unknown };

export function stubApi(respond: (request: SeenRequest) => FakeReply): SeenRequest[] {
  const seen: SeenRequest[] = [];
  vi.spyOn(client, 'send').mockImplementation(async (url, call) => {
    const request = { url, method: call.method, path: new URL(url).pathname, headers: new Headers(call.headers), body: call.body };
    seen.push(request);
    const reply = respond(request);
    return { status: reply.status ?? 200, body: reply.body ?? {} };
  });
  return seen;
}
