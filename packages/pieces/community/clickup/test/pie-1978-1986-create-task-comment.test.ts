import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickupCreateTaskComment } from '../src/lib/actions/comments/clickup-create-task-comment';
import { createClickupTaskComment } from '../src/lib/actions/comments/create-task-comment';
import { aiText, mockClickUp, propsOf, runAction } from './clickup-test-helpers';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1978: a comment without an assignee stays unassigned', () => {
  it.each([
    ['agent step', clickupCreateTaskComment],
    ['builder step', createClickupTaskComment],
  ] as const)('%s', async (_name, action) => {
    const calls = mockClickUp((call) => (call.path === 'user' ? { user: { id: 11 } } : { id: 'cm1' }));
    await runAction(action, { task_id: 't1', comment: 'Ready' });
    const body = calls.find((call) => call.method === 'POST')?.body;
    expect(body).toBeDefined();
    expect(body?.['assignee']).toBeUndefined();
  });
});

describe('PIE-1986: the agent text does not promise a mention that is not sent', () => {
  it('drops the @-style wording or offers a mention field', () => {
    const hasMentionField = Object.values(propsOf(clickupCreateTaskComment)).some((prop) =>
      /mention/i.test(prop.displayName)
    );
    expect(hasMentionField || !/@-style/i.test(aiText(clickupCreateTaskComment))).toBe(true);
  });
});
