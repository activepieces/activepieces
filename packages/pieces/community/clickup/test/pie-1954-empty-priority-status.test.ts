import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickupCreateTaskAi } from '../src/lib/actions/tasks/clickup-create-task';
import { clickupUpdateTaskAi } from '../src/lib/actions/tasks/clickup-update-task';
import { createClickupSubtask } from '../src/lib/actions/tasks/create-subtask';
import { createClickupTask } from '../src/lib/actions/tasks/create-task';
import { mockClickUp, runAction } from './clickup-test-helpers';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1954: an empty mapped Priority or Status is left out', () => {
  it.each([
    ['Create Task', createClickupTask],
    ['Create Subtask', createClickupSubtask],
    ['Create Task (AI)', clickupCreateTaskAi],
  ] as const)('%s', async (_name, action) => {
    const calls = mockClickUp(() => ({ id: 'task1' }));
    await runAction(action, { list_id: 'l1', task_id: 'p1', name: 'Demo', priority_id: '', status_id: '' });
    const body = calls.find((call) => call.method === 'POST')?.body;
    expect(body).toMatchObject({ name: 'Demo' });
    expect(body?.['priority']).toBeUndefined();
    expect(body?.['status']).toBeUndefined();
  });

  it.each([
    ['priority_id', 'priority'],
    ['status_id', 'status'],
  ])('Update Task (AI) %s', async (prop, key) => {
    const calls = mockClickUp(() => ({ id: 'task1' }));
    await runAction(clickupUpdateTaskAi, { task_id: 'task1', name: 'Demo', [prop]: '' });
    const body = calls.find((call) => call.method === 'PUT')?.body;
    expect(body).toMatchObject({ name: 'Demo' });
    expect(body?.[key]).toBeUndefined();
  });
});
