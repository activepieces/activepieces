import { HttpError, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, createMockActionContext } from '@activepieces/pieces-framework';
import { vi } from 'vitest';

const AUTH = {
  type: AppConnectionType.OAUTH2,
  access_token: 'test-token',
  data: {},
};

export function mockClickUp(answer: (call: ClickUpCall) => unknown): ClickUpCall[] {
  const calls: ClickUpCall[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    const call = toCall(request);
    calls.push(call);
    const result = answer(call);
    if (!(result instanceof Reply)) {
      return { status: 200, headers: {}, body: result as never };
    }
    if (result.status >= 400) {
      throw new HttpError(request.body, { status: result.status, responseBody: result.body });
    }
    return { status: result.status, headers: {}, body: result.body as never };
  });
  return calls;
}

export function reply(status: number, body: unknown): Reply {
  return new Reply(status, body);
}

export async function runAction(action: unknown, propsValue: Record<string, unknown>): Promise<unknown> {
  return (action as Runnable).run({
    ...createMockActionContext({ propsValue: propsValue as never }),
    auth: AUTH,
  });
}

export async function loadOptions(prop: unknown, values: Record<string, unknown>, searchValue?: string): Promise<Option[]> {
  const state = await (prop as { options: Resolver<{ options: Option[] }> }).options(
    { auth: AUTH, ...values },
    { searchValue }
  );
  return state.options;
}

export async function loadFields(prop: unknown, values: Record<string, unknown>): Promise<Record<string, Described>> {
  return (prop as { props: Resolver<Record<string, Described>> }).props({ auth: AUTH, ...values }, {});
}

export function propsOf(step: unknown): Record<string, Described> {
  return (step as { props: Record<string, Described> }).props;
}

export function aiText(step: unknown): string {
  const { description, aiMetadata } = step as {
    description: string;
    aiMetadata?: { description?: string };
  };
  return `${description} ${aiMetadata?.description ?? ''}`;
}

export function triggerContext({ propsValue = {}, body, stored = new Map<string, unknown>() }: {
  propsValue?: Record<string, unknown>;
  body?: unknown;
  stored?: Map<string, unknown>;
}) {
  return {
    auth: AUTH,
    propsValue,
    payload: { body, headers: {}, queryParams: {} },
    webhookUrl: 'https://example.com/webhook/flow-1',
    store: {
      put: async (key: string, value: unknown) => {
        stored.set(key, value);
        return value;
      },
      get: async (key: string) => stored.get(key) ?? null,
      delete: async (key: string) => {
        stored.delete(key);
      },
    },
  };
}

function toCall(request: HttpRequest): ClickUpCall {
  const url = new URL(request.url);
  return {
    method: String(request.method),
    path: url.pathname.replace(/^\/api\/v[23]\//, ''),
    query: { ...Object.fromEntries(url.searchParams), ...request.queryParams },
    body: request.body as Record<string, unknown> | undefined,
  };
}

class Reply {
  constructor(readonly status: number, readonly body: unknown) {}
}

export type ClickUpCall = {
  method: string;
  path: string;
  query: Record<string, unknown>;
  body: Record<string, unknown> | undefined;
};
type Resolver<T> = (values: Record<string, unknown>, ctx: unknown) => Promise<T>;
type Runnable = { run: (context: unknown) => Promise<unknown> };
type Option = { label: string; value: unknown };
type Described = {
  type: string;
  displayName: string;
  description?: string;
  refreshOnSearch?: boolean;
};
