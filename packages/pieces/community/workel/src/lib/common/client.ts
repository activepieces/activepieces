import { randomUUID } from 'crypto';
import { HttpMethod, HttpRequest, QueryParams, httpClient } from '@activepieces/pieces-common';

export const WORKEL_API_BASE_URL = 'https://api.workel.com/api/public/v1';

export const workelClient = {
  get<T>({ apiKey, path, query }: { apiKey: string; path: string; query?: Record<string, QueryValue> }): Promise<T> {
    return send<T>({
      method: HttpMethod.GET,
      url: `${WORKEL_API_BASE_URL}${path}`,
      headers: authHeaders(apiKey),
      queryParams: toQueryParams(query),
    });
  },

  post<T>({ apiKey, path, body }: { apiKey: string; path: string; body: Record<string, unknown> }): Promise<T> {
    return send<T>({
      method: HttpMethod.POST,
      url: `${WORKEL_API_BASE_URL}${path}`,
      headers: {
        ...authHeaders(apiKey),
        'Content-Type': 'application/json',
        'Idempotency-Key': randomUUID(),
      },
      body,
    });
  },

  patch<T>({ apiKey, path, body }: { apiKey: string; path: string; body: Record<string, unknown> }): Promise<T> {
    return send<T>({
      method: HttpMethod.PATCH,
      url: `${WORKEL_API_BASE_URL}${path}`,
      headers: { ...authHeaders(apiKey), 'Content-Type': 'application/json' },
      body,
    });
  },

  postFile<T>({
    apiKey,
    path,
    fileName,
    data,
  }: {
    apiKey: string;
    path: string;
    fileName: string;
    data: Buffer;
  }): Promise<T> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(data)], { type: 'application/octet-stream' }), fileName);
    return send<T>({
      method: HttpMethod.POST,
      url: `${WORKEL_API_BASE_URL}${path}`,
      headers: { ...authHeaders(apiKey), 'Idempotency-Key': randomUUID() },
      body: form,
    });
  },

  async paginate<T>({
    apiKey,
    path,
    query = {},
    maxItems = Number.POSITIVE_INFINITY,
  }: {
    apiKey: string;
    path: string;
    query?: Record<string, QueryValue>;
    maxItems?: number;
  }): Promise<T[]> {
    const fetchPages = async (cursor: string | null, collected: T[]): Promise<T[]> => {
      const page = await workelClient.get<WorkelPage<T>>({
        apiKey,
        path,
        query: {
          ...query,
          limit: Math.min(MAX_PAGE_SIZE, Math.max(1, maxItems - collected.length)),
          cursor: cursor ?? undefined,
        },
      });
      const items = [...collected, ...page.data];
      const nextCursor = page.meta?.next_cursor ?? null;
      if (nextCursor && items.length < maxItems) {
        return fetchPages(nextCursor, items);
      }
      return items;
    };
    const items = await fetchPages(null, []);
    return items.slice(0, maxItems);
  },

  parseEpochMs(value: string | null | undefined): number {
    if (!value) return NaN;
    return Date.parse(value);
  },

  flattenTask(task: WorkelTask): FlatWorkelTask {
    const { card, ...rest } = task;
    return {
      ...rest,
      column_id: card?.id ?? null,
      column_name: card?.name ?? null,
      column_is_done: card?.is_done ?? null,
    };
  },
};

function toQueryParams(query?: Record<string, QueryValue>): QueryParams | undefined {
  if (!query) return undefined;
  return Object.fromEntries(
    Object.entries(query)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => [key, String(value)])
  );
}

function authHeaders(apiKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    Accept: 'application/json',
  };
}

async function send<T>(request: HttpRequest): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    timeout: REQUEST_TIMEOUT_MS,
    ...request,
  });
  return response.body;
}

const MAX_PAGE_SIZE = 100;
const REQUEST_TIMEOUT_MS = 30000;

type QueryValue = string | number | boolean | null | undefined;

export type WorkelPage<T> = {
  data: T[];
  meta: { next_cursor: string | null };
};

export type WorkelItem<T> = {
  data: T;
};

export type WorkelMe = {
  workspace: { name: string; id?: string };
  key: { name: string; scopes: string[] };
};

export type WorkelProject = {
  id: string;
  name: string;
  description: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type WorkelColumn = {
  id: string;
  name: string;
  is_done: boolean;
  order?: number;
};

export type WorkelMember = {
  id: string;
  name: string;
  email: string;
  role: 'owner' | 'admin' | 'member' | null;
  joined_at: string | null;
};

export type WorkelTask = {
  id: string;
  title: string;
  description?: string | null;
  project_id: string | null;
  card: WorkelColumn | null;
  priority: string | null;
  due_date: string | null;
  due_time: string | null;
  progress: number | null;
  completed: boolean;
  assignee_ids: string[];
  created_at: string | null;
  updated_at: string | null;
};

export type FlatWorkelTask = Omit<WorkelTask, 'card'> & {
  column_id: string | null;
  column_name: string | null;
  column_is_done: boolean | null;
};

export type WorkelEvent = {
  id: string;
  title: string;
  description: string | null;
  date: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  project_id: string | null;
  workspace_id: string | null;
  color: string | null;
  repeat: string;
  created_at: string | null;
  updated_at: string | null;
};

export type WorkelComment = {
  id: string;
  body: string;
  author: { id: string; name: string } | null;
  created_at: string | null;
};

export type WorkelAttachment = {
  id: string;
  name: string | null;
  url: string | null;
  type: string | null;
  size: number | null;
  created_at: string | null;
};

export type WorkelTimeEntry = {
  id: string;
  task_id: string;
  project_id: string | null;
  user: { id: string; name: string } | null;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  running: boolean;
  billable: boolean;
  note: string | null;
  source: string | null;
  created_at: string | null;
  updated_at: string | null;
};
