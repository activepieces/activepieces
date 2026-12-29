import { describe, expect, it } from 'vitest';
import { clickupGetTaskComments } from '../src/lib/actions/comments/clickup-get-task-comments';
import { getClickupTaskComments } from '../src/lib/actions/comments/get-task-comments';
import { clickupAddTaskDependencyAi } from '../src/lib/actions/tasks/clickup-add-task-dependency';
import { clickupDeleteTaskDependencyAi } from '../src/lib/actions/tasks/clickup-delete-task-dependency';
import { clickupGetTaskAi } from '../src/lib/actions/tasks/clickup-get-task';
import { getClickupTask } from '../src/lib/actions/tasks/get-task';
import { propsOf } from './clickup-test-helpers';

describe('PIE-1930: the task ID field explains custom task IDs', () => {
  it.each([
    ['Get Task', getClickupTask],
    ['Get Task (AI)', clickupGetTaskAi],
    ['Get Task Comments', getClickupTaskComments],
    ['Get Task Comments (AI)', clickupGetTaskComments],
    ['Add Task Dependency (AI)', clickupAddTaskDependencyAi],
    ['Delete Task Dependency (AI)', clickupDeleteTaskDependencyAi],
  ] as const)('%s', (_name, action) => {
    expect(propsOf(action)['task_id'].description ?? '').toMatch(/custom/i);
  });
});
