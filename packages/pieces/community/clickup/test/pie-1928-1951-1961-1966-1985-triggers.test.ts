import { WebhookRenewStrategy } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickup } from '../src';
import { mockClickUp, propsOf, reply, triggerContext } from './clickup-test-helpers';

const TRIGGERS = Object.values(clickup.triggers());
const PLACES = ['space_id', 'folder_id', 'list_id', 'task_id'];
const ENRICHED = [
  'clickup_trigger_task_created',
  'clickup_trigger_task_updated',
  'clickup_trigger_task_comment_posted',
  'clickup_trigger_task_comment_updated',
  'task_tag_updated',
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1928: a failed task lookup does not lose the event', () => {
  it.each(ENRICHED.flatMap((name) => [404, 500].map((status) => [name, status] as const)))(
    '%s on %i',
    async (name, status) => {
      mockClickUp(() => reply(status, { err: 'Not available' }));
      const events = await runTrigger(name, { event: 'any', task_id: 't1', webhook_id: 'wh1' });
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ task_id: 't1' });
    }
  );
});

describe('PIE-1951: no trigger registers an event ClickUp refuses', () => {
  it('has no Automation Created trigger', () => {
    expect(TRIGGERS.map((trigger) => trigger.name)).not.toContain('clickup_trigger_automation_created');
  });
});

describe('PIE-1961: Task Status Updated ignores new tasks', () => {
  it('skips the event of a new task', async () => {
    const events = await runTrigger(
      'clickup_trigger_task_status_updated',
      statusEvent({ status: null, color: '#000000', type: 'removed', orderindex: -1 })
    );
    expect(events).toEqual([]);
  });

  it('keeps a real change', async () => {
    const events = await runTrigger(
      'clickup_trigger_task_status_updated',
      statusEvent({ status: 'open', color: '#000000', type: 'open', orderindex: 0 })
    );
    expect(events).toHaveLength(1);
  });
});

describe('PIE-1966: only places that can hold the event are offered', () => {
  it.each([
    ['clickup_trigger_space_created', []],
    ['clickup_trigger_folder_created', ['space_id']],
    ['clickup_trigger_list_created', ['space_id', 'folder_id']],
    ['clickup_trigger_goal_created', []],
    ['clickup_trigger_key_result_created', []],
    ['clickup_trigger_task_created', PLACES],
  ])('%s', (name, expected) => {
    const props = propsOf(triggerNamed(name));
    expect(PLACES.filter((place) => place in props)).toEqual(expected);
  });
});

describe('PIE-1985: the webhook is checked on a schedule', () => {
  it.each(TRIGGERS.map((trigger) => [trigger.name, trigger] as const))('%s has a schedule', (_name, trigger) => {
    expect(trigger.renewConfiguration.strategy).toBe(WebhookRenewStrategy.CRON);
  });

  it.each([
    ['sets a suspended webhook active', [{ id: 'wh1', endpoint: 'https://example.com/webhook/flow-1', health: { status: 'suspended', fail_count: 100 } }], 'PUT'],
    ['creates a missing webhook again', [], 'POST'],
  ])('%s', async (_name, webhooks, method) => {
    const stored = new Map<string, unknown>();
    const propsValue = { workspace_id: 'w1' };
    const calls = mockClickUp((call) =>
      call.method === 'GET' ? { webhooks } : { id: 'wh1', webhook: { id: 'wh1' } }
    );
    const trigger = triggerNamed('clickup_trigger_task_created');
    await trigger.onEnable(triggerContext({ propsValue, stored }) as never);
    expect(stored.size).toBe(1);
    const callsOfEnable = calls.length;
    await trigger.onRenew(triggerContext({ propsValue, stored }) as never);
    expect(calls.slice(callsOfEnable).map((call) => call.method)).toContain(method);
  });
});

function triggerNamed(name: string) {
  const found = TRIGGERS.find((trigger) => trigger.name === name);
  if (!found) {
    throw new Error(`No trigger named ${name}`);
  }
  return found;
}

function runTrigger(name: string, body: unknown): Promise<unknown[]> {
  return triggerNamed(name).run(triggerContext({ body }) as never);
}

function statusEvent(before: Record<string, unknown>): unknown {
  return {
    event: 'taskStatusUpdated',
    task_id: 't1',
    webhook_id: 'wh1',
    history_items: [
      { id: 'h1', field: 'status', before, after: { status: 'to do', color: '#87909e', type: 'open', orderindex: 0 } },
    ],
  };
}
