import { vi } from 'vitest';
import { httpClient, HttpRequest } from '@activepieces/pieces-common';
import { AppConnectionType, TestOrRunHookContext, TriggerStrategy } from '@activepieces/pieces-framework';
import { createMockPollingTriggerContext } from '../../../framework/src/lib/test';
import { hootsuiteAuth } from '../src/lib/auth';

const WINDOW_LIMIT_MS = 28 * 86_400_000;

export function createVendor() {
  const messages: VendorMessage[] = [];
  const calls: Record<string, string>[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request: HttpRequest) => {
    const query = request.queryParams ?? {};
    calls.push({ ...query });
    const start = Date.parse(query['startTime'] ?? '');
    const end = Date.parse(query['endTime'] ?? '');
    if (Number.isNaN(start) || Number.isNaN(end) || end - start > WINDOW_LIMIT_MS || end < start) {
      throw new Error('Hootsuite 400: startTime and endTime are required and at most 4 weeks apart');
    }
    const limit = Math.min(Number(query['limit'] ?? '50'), 100);
    const offset = Number(query['cursor'] ?? '0');
    const matching = messages
      .filter((m) => !query['state'] || m.state === query['state'])
      .filter((m) => {
        const t = Date.parse(m.scheduledSendTime);
        return t >= start && t <= end;
      })
      .sort((a, b) => Date.parse(a.scheduledSendTime) - Date.parse(b.scheduledSendTime));
    const page = matching.slice(offset, offset + limit);
    const next = offset + limit < matching.length ? String(offset + limit) : null;
    return {
      status: 200,
      headers: {},
      body: { data: page.map((m) => ({ ...m })), metadata: { cursor: { next, previous: null } } },
    };
  });
  return { messages, calls };
}

export function memoryStore() {
  const data = new Map<string, string>();
  return {
    data,
    async put<T>(key: string, value: T) {
      data.set(key, JSON.stringify(value));
      return value;
    },
    async get<T>(key: string): Promise<T | null> {
      const raw = data.get(key);
      return raw === undefined ? null : JSON.parse(raw);
    },
    async delete(key: string) {
      data.delete(key);
    },
  };
}

export function triggerContext({
  store,
  isRepublish,
}: {
  store: ReturnType<typeof memoryStore>;
  isRepublish?: boolean;
}): TestOrRunHookContext<typeof hootsuiteAuth, Record<string, never>, TriggerStrategy.POLLING> {
  const base = createMockPollingTriggerContext<Record<string, never>>({ propsValue: {} });
  return {
    ...base,
    files: { write: async () => 'test-file-url' },
    auth: { type: AppConnectionType.OAUTH2, access_token: 'token', data: {} },
    store,
    isRepublish,
  };
}

export function idsOf(result: unknown): string[] {
  if (!Array.isArray(result)) {
    throw new Error('expected an array of posts');
  }
  return result.map((item: unknown) => {
    if (typeof item === 'object' && item !== null && 'id' in item && typeof item.id === 'string') {
      return item.id;
    }
    throw new Error('expected a post with an id');
  });
}

export type VendorMessage = {
  id: string;
  state: string;
  scheduledSendTime: string;
  text?: string;
  postUrl?: string;
  socialProfile?: { id: string };
};
