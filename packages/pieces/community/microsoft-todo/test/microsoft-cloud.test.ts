import type { OAuth2ConnectionValueWithApp } from '@activepieces/core-piece-types';
import { AppConnectionType, createMockActionContext } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTodoClient } from '../src/lib/common';
import { getGraphBaseUrl, isCommercialCloud, microsoftCloudProperty } from '../src/lib/common/microsoft-cloud';
import { taskCompletedTrigger } from '../src/lib/triggers/task-completed';

type TaskCompletedContext = Parameters<typeof taskCompletedTrigger.onEnable>[0];

const DOD_CLOUD = 'login.microsoftonline.us:443';
const TOKEN = 'test-token';
const captured: { url: string; method: string; authorization: string | null }[] = [];

beforeEach(() => {
  captured.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      captured.push({ url, method: init?.method ?? 'GET', authorization: new Headers(init?.headers).get('authorization') });
      return new Response(JSON.stringify({ id: 'graph-id', value: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cloud options', () => {
  it('keeps the existing stored values and adds a distinct DoD value', () => {
    expect(microsoftCloudProperty.options.options.map((option) => [option.label, option.value])).toEqual([
      ['Commercial (Global)', 'login.microsoftonline.com'],
      ['US Government (GCC High)', 'login.microsoftonline.us'],
      ['US Government (DoD)', DOD_CLOUD],
    ]);
  });

  it('maps each cloud to its Graph root', () => {
    expect(getGraphBaseUrl('login.microsoftonline.com')).toBe('https://graph.microsoft.com');
    expect(getGraphBaseUrl('login.microsoftonline.us')).toBe('https://graph.microsoft.us');
    expect(getGraphBaseUrl(DOD_CLOUD)).toBe('https://dod-graph.microsoft.us');
    expect(getGraphBaseUrl(undefined)).toBe('https://graph.microsoft.com');
  });
});

function connection(cloud: string): OAuth2ConnectionValueWithApp {
  return {
    type: AppConnectionType.OAUTH2,
    client_id: 'client-id',
    client_secret: 'client-secret',
    redirect_url: 'https://example.invalid/redirect',
    token_type: 'Bearer',
    access_token: TOKEN,
    refresh_token: 'refresh-token',
    claimed_at: 0,
    scope: '',
    token_url: `https://${cloud}/common/oauth2/v2.0/token`,
    data: {},
    props: { cloud },
  };
}

function taskCompletedContext(cloud: string): TaskCompletedContext {
  return {
    ...createMockActionContext<typeof taskCompletedTrigger.props>({ propsValue: { task_list_id: 'list-1' } }),
    auth: connection(cloud),
    webhookUrl: 'https://example.invalid/webhook',
    payload: { body: {}, headers: {}, queryParams: {} },
    server: { apiUrl: 'https://example.invalid/api/', publicUrl: 'https://example.invalid/', token: '' },
  };
}

describe('DoD requests', () => {
  it('sends Graph calls to dod-graph with the bearer token', async () => {
    await createTodoClient(connection(DOD_CLOUD)).api('/me/todo/lists').get();
    expect(captured).toEqual([
      { url: 'https://dod-graph.microsoft.us/v1.0/me/todo/lists', method: 'GET', authorization: `Bearer ${TOKEN}` },
    ]);
  });
});

describe('Task Completed on national clouds', () => {
  it('treats only the commercial cloud as commercial', () => {
    expect(isCommercialCloud(connection('login.microsoftonline.com'))).toBe(true);
    expect(isCommercialCloud(connection('login.microsoftonline.us'))).toBe(false);
    expect(isCommercialCloud(connection(DOD_CLOUD))).toBe(false);
  });

  it.each([DOD_CLOUD, 'login.microsoftonline.us'])('refuses to enable on %s before calling Graph', async (cloud) => {
    await expect(taskCompletedTrigger.onEnable(taskCompletedContext(cloud))).rejects.toThrow(
      'Task Completed works only with the Commercial (Global) cloud, because Microsoft offers To Do webhooks only there. Use the New or Updated Task trigger instead.',
    );
    expect(captured).toHaveLength(0);
  });

  it('still creates the subscription on the commercial cloud', async () => {
    await taskCompletedTrigger.onEnable(taskCompletedContext('login.microsoftonline.com'));
    expect(captured).toEqual([
      { url: 'https://graph.microsoft.com/v1.0/subscriptions', method: 'POST', authorization: `Bearer ${TOKEN}` },
    ]);
  });
});
