import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickup } from '../src';
import { clickupCommon } from '../src/lib/common';
import { loadOptions, mockClickUp, propsOf } from './clickup-test-helpers';

const AGENT_TASK_STEPS = Object.values(clickup.actions())
  .filter((action) => action.audience !== 'human' && 'task_id' in propsOf(action))
  .map((action) => [action.name, action] as const);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1920: the Task picker loads subtasks and tasks from other lists', () => {
  it.each(['subtasks', 'include_timl'])('sends %s', async (parameter) => {
    const calls = mockClickUp(() => ({ tasks: [{ id: 't1', name: 'Demo' }], last_page: true }));
    await loadOptions(clickupCommon.task_id(), { space_id: 's1', list_id: 'l1' });
    expect(String(calls[0].query[parameter])).toBe('true');
  });
});

describe('PIE-1927: agents can give the ID of a task that is not listed', () => {
  it('covers the agent steps that take a task', () => {
    expect(AGENT_TASK_STEPS.length).toBeGreaterThanOrEqual(13);
  });

  it.each(AGENT_TASK_STEPS)('%s', (_name, action) => {
    const prop = propsOf(action)['task_id'];
    expect(prop.type === 'SHORT_TEXT' || prop.refreshOnSearch === true).toBe(true);
  });
});
