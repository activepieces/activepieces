import { afterEach, describe, expect, it, vi } from 'vitest';
import { getClickupTaskByName } from '../src/lib/actions/tasks/get-task-by-name';
import { mockClickUp, runAction } from './clickup-test-helpers';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1917: Get Task by Name looks through every task of the list', () => {
  it.each([
    ['closed tasks', 'include_closed'],
    ['subtasks', 'subtasks'],
    ['tasks from other lists', 'include_timl'],
  ])('%s', async (_name, parameter) => {
    const calls = mockClickUp((call) => ({
      tasks: Number(call.query['page'] ?? 0) === 0 ? [{ id: 't1', name: 'Demo' }] : [],
    }));
    await runAction(getClickupTaskByName, { list_id: 'l1', name: 'Demo', task_name: 'Demo' });
    expect(calls[0].path).toBe('list/l1/task');
    expect(String(calls[0].query[parameter])).toBe('true');
  });
});
