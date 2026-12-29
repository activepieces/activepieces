import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickup } from '../src';
import { mockClickUp, reply, triggerContext } from './clickup-test-helpers';

const ENDPOINT = 'https://example.com/webhook/flow-1';
const OTHER_ENDPOINT = 'https://example.com/webhook/flow-2';
const KEY = 'clickup_task_created_trigger';
const propsValue = { workspace_id: 'w1' };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('renewing a webhook', () => {
  it('does not check every trigger type in the same minute', () => {
    const schedules = Object.values(clickup.triggers()).map(({ renewConfiguration }) => JSON.stringify(renewConfiguration));
    expect(new Set(schedules).size).toBeGreaterThan(15);
    schedules.forEach((schedule) => expect(schedule).toMatch(/"[0-5]?\d \*\/12 \* \* \*"/));
  });

  it('tries the check again after a 429', async () => {
    vi.useFakeTimers();
    const replies = [reply(429, {}), { webhooks: [hook({ id: 'wh1' })] }];
    const calls = mockClickUp(() => replies.shift());
    const stored = new Map<string, unknown>([[KEY, { id: 'wh1' }]]);
    const renewal = created().onRenew(triggerContext({ propsValue, stored }) as never);
    await vi.runAllTimersAsync();
    await renewal;
    expect(calls.map((call) => call.method)).toEqual(['GET', 'GET']);
  });

  it('leaves a healthy webhook alone', async () => {
    const { calls } = await renew({ webhooks: [hook({ id: 'wh1' })] });
    expect(calls.map((call) => call.method)).toEqual(['GET']);
  });

  it('reactivates a suspended webhook', async () => {
    const { calls } = await renew({ webhooks: [hook({ id: 'wh1', status: 'suspended' })] });
    expect(calls[1]).toMatchObject({
      method: 'PUT',
      path: 'webhook/wh1',
      body: { endpoint: ENDPOINT, events: ['taskCreated'], status: 'active' },
    });
  });

  it('stores the id of a recreated webhook and does not create a second one', async () => {
    const { calls, stored } = await renew({ webhooks: [] });
    expect(calls.map((call) => call.method)).toEqual(['GET', 'POST']);
    expect(stored.get(KEY)).toMatchObject({ id: 'wh-new' });
    const second = await renew({ webhooks: [hook({ id: 'wh-new' })], stored });
    expect(second.calls.map((call) => call.method)).toEqual(['GET']);
  });

  it('takes over a matching webhook instead of adding a duplicate', async () => {
    const { calls, stored } = await renew({ webhooks: [hook({ id: 'wh2' })] });
    expect(calls.map((call) => call.method)).toEqual(['GET']);
    expect(stored.get(KEY)).toMatchObject({ id: 'wh2' });
  });

  it('removes the webhook of an earlier connection when it still can', async () => {
    const stored = new Map<string, unknown>([[KEY, { id: 'wh1', webhook: hook({ id: 'wh1' }) }]]);
    const { calls } = await renew({ webhooks: [], stored });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET team/w1/webhook',
      'POST team/w1/webhook',
      'DELETE webhook/wh1',
    ]);
  });

  it('removes duplicates of this flow and keeps the webhooks of others', async () => {
    const { calls } = await renew({
      webhooks: [hook({ id: 'wh1' }), hook({ id: 'wh2' }), { ...hook({ id: 'wh3' }), endpoint: OTHER_ENDPOINT }],
    });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET team/w1/webhook',
      'DELETE webhook/wh2',
    ]);
  });

  it('does not touch a stored webhook that points somewhere else', async () => {
    const { calls } = await renew({ webhooks: [{ ...hook({ id: 'wh1' }), endpoint: OTHER_ENDPOINT }] });
    expect(calls.map((call) => call.method)).toEqual(['GET', 'POST']);
  });

  it.each([
    ['another flow', { ...hook({ id: 'wh2' }), endpoint: OTHER_ENDPOINT }],
  ])('does not take over the webhook of %s', async (_name, webhook) => {
    const { calls } = await renew({ webhooks: [webhook] });
    expect(calls.map((call) => call.method)).toEqual(['GET', 'POST']);
  });

  it('does not create a webhook when the check itself fails', async () => {
    const calls = mockClickUp(() => reply(500, {}));
    await expect(created().onRenew(triggerContext({ propsValue }) as never)).rejects.toThrow();
    expect(calls.map((call) => call.method)).toEqual(['GET']);
  });
});

describe('turning a trigger on', () => {
  it('reuses the webhook an interrupted attempt left behind', async () => {
    const { calls, stored } = await enable([hook({ id: 'wh9' })]);
    expect(calls.map((call) => call.method)).toEqual(['GET']);
    expect(stored.get(KEY)).toMatchObject({ id: 'wh9' });
  });

  it('replaces a leftover with other settings', async () => {
    const { calls, stored } = await enable([{ ...hook({ id: 'wh9' }), list_id: 5 }]);
    expect(calls.map((call) => call.method)).toEqual(['GET', 'POST', 'DELETE']);
    expect(stored.get(KEY)).toMatchObject({ id: 'wh-new' });
  });

  it('replaces a leftover that listens to a narrower place', async () => {
    const leftover = { ...hook({ id: 'wh9' }), events: ['taskTagUpdated'], space_id: 7, list_id: 5 };
    const calls = mockClickUp((call) => (call.method === 'GET' ? { webhooks: [leftover] } : { id: 'wh-new' }));
    const trigger = clickup.triggers()['task_tag_updated'];
    await trigger.onEnable(triggerContext({ propsValue: { ...propsValue, space_id: '7' } }) as never);
    expect(calls.map((call) => call.method)).toEqual(['GET', 'POST', 'DELETE']);
  });

  it('still turns on when the webhooks cannot be listed', async () => {
    const calls = mockClickUp((call) => (call.method === 'GET' ? reply(500, {}) : { id: 'wh-new' }));
    await created().onEnable(triggerContext({ propsValue }) as never);
    expect(calls.map((call) => call.method)).toEqual(['GET', 'POST']);
  });
});

describe('turning a trigger off', () => {
  it('accepts a webhook that is already gone', async () => {
    mockClickUp(() => reply(404, {}));
    const stored = new Map<string, unknown>([[KEY, { id: 'wh1' }]]);
    await expect(created().onDisable(triggerContext({ propsValue, stored }) as never)).resolves.toBeUndefined();
  });

  it('still reports other failures', async () => {
    mockClickUp(() => reply(500, {}));
    const stored = new Map<string, unknown>([[KEY, { id: 'wh1' }]]);
    await expect(created().onDisable(triggerContext({ propsValue, stored }) as never)).rejects.toThrow();
  });
});

describe('task lookup', () => {
  it('passes the event on after a 401', async () => {
    mockClickUp(() => reply(401, { err: 'Token invalid' }));
    expect(await created().run(triggerContext({ body: { task_id: 't1' } }) as never)).toEqual([
      { task_id: 't1', task_error: 'The task could not be loaded (status 401): Token invalid' },
    ]);
  });

  it('tries a server error once more', async () => {
    vi.useFakeTimers();
    const calls = mockClickUp(() => reply(500, {}));
    const events = created().run(triggerContext({ body: { task_id: 't1' } }) as never);
    await vi.runAllTimersAsync();
    expect(await events).toMatchObject([{ task_error: expect.any(String) }]);
    expect(calls).toHaveLength(2);
  });

  it('tries again after a 429', async () => {
    vi.useFakeTimers();
    const answers = [reply(429, {}), { id: 't1' }];
    const calls = mockClickUp(() => answers.shift());
    const events = created().run(triggerContext({ body: { task_id: 't1' } }) as never);
    await vi.runAllTimersAsync();
    expect(await events).toEqual([{ task_id: 't1', task: { id: 't1' } }]);
    expect(calls).toHaveLength(2);
  });

  it('passes the event on when the limit lasts', async () => {
    vi.useFakeTimers();
    const calls = mockClickUp(() => reply(429, {}));
    const events = created().run(triggerContext({ body: { task_id: 't1' } }) as never);
    await vi.runAllTimersAsync();
    expect(await events).toMatchObject([{ task_id: 't1', task_error: expect.stringContaining('429') }]);
    expect(calls).toHaveLength(4);
  });
});

describe('saved places', () => {
  it('ignores a place a saved flow still holds but the trigger no longer offers', async () => {
    const calls = mockClickUp((call) => (call.method === 'GET' ? { webhooks: [] } : { id: 'wh1' }));
    await named('clickup_trigger_list_created').onEnable(
      triggerContext({ propsValue: { ...propsValue, folder_id: 'f1', list_id: 'l1' } }) as never
    );
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({ endpoint: ENDPOINT, events: ['listCreated'], folder_id: 'f1' });
  });

  it('keeps sending every place that is still offered', async () => {
    const calls = mockClickUp((call) => (call.method === 'GET' ? { webhooks: [] } : { id: 'wh1' }));
    await created().onEnable(
      triggerContext({ propsValue: { ...propsValue, space_id: 's1', list_id: 'l1' } }) as never
    );
    expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({ space_id: 's1', list_id: 'l1' });
  });
});

async function enable(webhooks: unknown[]) {
  const stored = new Map<string, unknown>();
  const calls = mockClickUp((call) => (call.method === 'GET' ? { webhooks } : { id: 'wh-new' }));
  await created().onEnable(triggerContext({ propsValue, stored }) as never);
  return { calls, stored };
}

async function renew({ webhooks, stored = new Map<string, unknown>([[KEY, { id: 'wh1' }]]) }: {
  webhooks: unknown[];
  stored?: Map<string, unknown>;
}) {
  vi.restoreAllMocks();
  const calls = mockClickUp((call) => (call.method === 'GET' ? { webhooks } : { id: 'wh-new' }));
  await created().onRenew(triggerContext({ propsValue, stored }) as never);
  return { calls, stored };
}

function hook({ id, status = 'active' }: { id: string; status?: string }) {
  return { id, endpoint: ENDPOINT, events: ['taskCreated'], health: { status, fail_count: 0 } };
}

function created() {
  return named('clickup_trigger_task_created');
}

function named(name: string) {
  return clickup.triggers()[name];
}
