import { afterEach, describe, expect, test, vi } from 'vitest';
import { createMockActionContext } from '@activepieces/pieces-framework';
import '../src';
import { todoistUpdateTaskAction } from '../src/lib/actions/update-task.action';
import { todoistUpdateTaskAiAction } from '../src/lib/actions/update-task.twin.action';

function stubUpdate(): SentRequest[] {
  const sent: SentRequest[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input.toString(), init);
      const body = await request.text();
      sent.push({ method: request.method, url: request.url, body: body ? JSON.parse(body) : {} });
      return new Response(JSON.stringify({ id: 't1', labels: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return sent;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each([
  ['update_task', todoistUpdateTaskAction],
  ['todoist_update_task', todoistUpdateTaskAiAction],
])('%s labels', (_name, action) => {
  function run(propsValue: Record<string, unknown>) {
    return action.run({
      ...createMockActionContext({ propsValue }),
      auth: { access_token: 'tok' },
    });
  }

  test('clear_labels sends an empty labels list', async () => {
    const sent = stubUpdate();
    await run({ task_id: 't1', labels: ['keep'], clear_labels: true });
    expect(sent).toHaveLength(1);
    expect(sent[0].method).toBe('POST');
    expect(sent[0].url).toBe('https://api.todoist.com/api/v1/tasks/t1');
    expect(sent[0].body.labels).toEqual([]);
  });

  test('an empty labels list with clear_labels false leaves labels out', async () => {
    const sent = stubUpdate();
    await run({ task_id: 't1', labels: [], clear_labels: false, priority: 2 });
    expect(sent[0].method).toBe('POST');
    expect(sent[0].body).not.toHaveProperty('labels');
    expect(sent[0].body.priority).toBe(2);
  });

  test('labels are sent when given and clear_labels is off', async () => {
    const sent = stubUpdate();
    await run({ task_id: 't1', labels: ['a', 'b'] });
    expect(sent[0].method).toBe('POST');
    expect(sent[0].body.labels).toEqual(['a', 'b']);
  });
});

type SentRequest = { method: string; url: string; body: Record<string, unknown> };
