import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpMethod } from '@activepieces/pieces-common';
import { AppConnectionType, AppConnectionValueForAuthProperty, InputPropertyMap, StaticPropsValue } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { assignTaskAction } from '../src/lib/actions/ai/assign-task';
import { microsoft365PlannerCustomApiCall } from '../src/lib/actions/custom-api-call';
import { updateTaskAction } from '../src/lib/actions/update-task';
import { microsoft365PlannerAuth } from '../src/lib/auth';
import { microsoft365PlannerApi } from '../src/lib/common/api';

const GRAPH = 'https://graph.microsoft.com/v1.0';
const CURRENT_USER = '4e98f8f1-bb03-4015-b8e0-19bb370949d8';
const NEW_USER = 'ca2a1df2-e36b-4987-9f6b-0ea462f4eb47';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Custom API Call', () => {
  it.each([
    ['/me/planner/tasks', `${GRAPH}/me/planner/tasks`],
    ['https://graph.microsoft.com/beta/me', 'https://graph.microsoft.com/beta/me'],
  ])('sends the token for %s', async (url, expected) => {
    const calls = stubFetch({ replies: [{ value: [] }] });
    await callGraph({ propsValue: { url: { url } } });
    expect(calls[0].url).toBe(expected);
    expect(calls[0].headers['authorization']).toBe('Bearer test-token');
  });

  it.each([
    ['login.microsoftonline.us', '/me', 'https://graph.microsoft.us/v1.0/me'],
    ['login.microsoftonline.us', 'https://dod-graph.microsoft.us/v1.0/me', 'https://dod-graph.microsoft.us/v1.0/me'],
  ])('keeps the government cloud of %s for %s', async (cloud, url, expected) => {
    const calls = stubFetch({ replies: [{}] });
    await callGraph({ propsValue: { url: { url } }, cloud });
    expect(calls[0].url).toBe(expected);
    expect(calls[0].headers['authorization']).toBe('Bearer test-token');
  });

  it.each([
    'https://files.example.com/a.png',
    'https://graph.microsoft.com.evil.example.com/v1.0/me',
    'https://graph.microsoft.com@evil.example.com/v1.0/me',
  ])('calls %s without the token', async (url) => {
    const calls = stubFetch({ replies: [{}] });
    await callGraph({ propsValue: { url: { url } } });
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls[0])).not.toContain('test-token');
  });

  it('refuses to send the token over http', async () => {
    const calls = stubFetch({ replies: [{}] });
    const url = { url: 'http://graph.microsoft.com/v1.0/me' };
    await expect(callGraph({ propsValue: { url } })).rejects.toThrow('https');
    const output = await callGraph({ propsValue: { url, failsafe: true } });
    expect(output).toMatchObject({ response: { status: 0, body: expect.stringContaining('https') } });
    expect(calls).toHaveLength(0);
  });

  it('joins a list in a query parameter with commas', async () => {
    const calls = stubFetch({ replies: [{}] });
    await callGraph({ propsValue: { url: { url: '/me' }, queryParams: { $select: ['id', 'title'] } } });
    expect(new URL(calls[0].url).searchParams.get('$select')).toBe('id,title');
  });

  it('sends a body of any shape', async () => {
    const calls = stubFetch({ replies: [{}, {}] });
    const url = { url: '/planner/tasks' };
    await callGraph({ propsValue: { method: HttpMethod.POST, url, body_type: 'json', body: { data: '{"title":"A"}' } } });
    await callGraph({ propsValue: { method: HttpMethod.POST, url, body: { title: 'B' } } });
    expect(calls.map((call) => call.body)).toEqual(['{"title":"A"}', '{"title":"B"}']);
  });

  it('declares no output schema, so headers and error output stay visible', () => {
    expect(microsoft365PlannerCustomApiCall.outputSchema).toBeUndefined();
  });
});

describe('assignees', () => {
  const task = {
    '@odata.etag': 'W/"1"',
    id: 'task-1',
    assignments: { [CURRENT_USER]: { assignedDateTime: '2025-10-14T13:40:12Z' } },
  };

  it('sends only the people who are not assigned yet', async () => {
    const calls = stubFetch({ replies: [task, {}] });
    await updateTask({ assignments: [CURRENT_USER, NEW_USER], title: 'New title' });
    expect(calls[1]).toMatchObject({ method: 'PATCH', url: `${GRAPH}/planner/tasks/task-1` });
    expect(calls[1].headers['if-match']).toBe('W/"1"');
    expect(JSON.parse(calls[1].body)).toEqual({
      title: 'New title',
      assignments: { [NEW_USER]: { '@odata.type': '#microsoft.graph.plannerAssignment', orderHint: ' !' } },
    });
  });

  it('keeps the other changes when everyone is already assigned', async () => {
    const calls = stubFetch({ replies: [task, {}] });
    await updateTask({ assignments: [CURRENT_USER.toUpperCase()], title: 'New title' });
    expect(JSON.parse(calls[1].body)).toEqual({ title: 'New title' });
  });

  it('sends no update when nothing would change', async () => {
    const calls = stubFetch({ replies: [task] });
    expect(await updateTask({ assignments: [CURRENT_USER] })).toEqual({ success: true });
    expect(calls.map((call) => call.method)).toEqual(['GET']);
  });

  it('returns the current task from Assign Task when nothing would change', async () => {
    const calls = stubFetch({ replies: [task] });
    const output = await assignTaskAction.run(
      context<typeof assignTaskAction.props>({ propsValue: { taskId: 'task-1', userIds: [CURRENT_USER] } })
    );
    expect(output).toMatchObject({ id: 'task-1' });
    expect(calls).toHaveLength(1);
  });

  it('still removes a current assignee', async () => {
    const calls = stubFetch({ replies: [task, {}] });
    await microsoft365PlannerApi.patchTask({ auth: authFor({}), taskId: 'task-1', fields: { assignments: { [CURRENT_USER]: null } } });
    expect(JSON.parse(calls[1].body)).toEqual({ assignments: { [CURRENT_USER]: null } });
  });
});

describe('dropdowns', () => {
  it('stops after five pages and says how to use other people', async () => {
    const calls = stubFetch({
      replies: [{ value: [{ id: 'u1', displayName: 'Sam Lee', mail: 'sam@example.com' }], '@odata.nextLink': `${GRAPH}/users?$skiptoken=next` }],
    });
    const state = await updateTaskAction.props.assignments.options({ auth: authFor({}) }, propertyContext());
    expect(calls).toHaveLength(5);
    expect(state.options[0].label).toBe('Sam Lee (sam@example.com)');
    expect(state.placeholder).toBe('First 5 shown. For others, map user IDs.');
  });

  it('shows the sign-in name when a person has no email', async () => {
    stubFetch({ replies: [{ value: [{ id: 'u1', displayName: 'Sam Lee', mail: null, userPrincipalName: 'sam@contoso.example' }] }] });
    const state = await updateTaskAction.props.assignments.options({ auth: authFor({}) }, propertyContext());
    expect(state.options).toEqual([{ label: 'Sam Lee (sam@contoso.example)', value: 'u1' }]);
    expect(state.placeholder).toBe('Select people');
  });
});

function authFor({ cloud = 'login.microsoftonline.com' }: { cloud?: string }): AppConnectionValueForAuthProperty<typeof microsoft365PlannerAuth> {
  return {
    type: AppConnectionType.OAUTH2,
    access_token: 'test-token',
    client_id: 'client',
    props: { cloud },
    data: {},
  };
}

function context<Props extends InputPropertyMap>({ propsValue, cloud }: { propsValue: StaticPropsValue<Props>; cloud?: string }) {
  return { ...createMockActionContext<Props>({ propsValue }), auth: authFor({ cloud }) };
}

function callGraph({ propsValue, cloud }: { propsValue: Record<string, unknown>; cloud?: string }) {
  return microsoft365PlannerCustomApiCall.run({
    ...createMockActionContext({ propsValue: { method: HttpMethod.GET, ...propsValue } }),
    auth: authFor({ cloud }),
  });
}

function updateTask(fields: { assignments?: string[]; title?: string }) {
  return updateTaskAction.run(
    context<typeof updateTaskAction.props>({
      propsValue: {
        planId: 'plan-1',
        id: 'task-1',
        info: undefined,
        title: undefined,
        assignments: undefined,
        startDateTime: undefined,
        dueDateTime: undefined,
        percentComplete: undefined,
        priority: undefined,
        ...fields,
      },
    })
  );
}

function propertyContext() {
  const { server, connections } = createMockActionContext({ propsValue: {} });
  return { server, connections, project: { id: 'project', externalId: async () => undefined }, flows: { list: async () => ({ data: [], next: null, previous: null }), current: { id: 'flow', version: { id: 'version' } } }, step: { name: 'step_1' }, searchValue: undefined, input: {} };
}

function stubFetch({ replies }: { replies: unknown[] }): RecordedCall[] {
  const calls: RecordedCall[] = [];
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const reply = replies[Math.min(calls.length, replies.length - 1)];
    calls.push({
      url: String(url),
      method: init.method ?? 'GET',
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: typeof init.body === 'string' ? init.body : '',
    });
    return new Response(JSON.stringify(reply), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  return calls;
}

type RecordedCall = { url: string; method: string; headers: Record<string, string>; body: string };
