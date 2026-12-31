import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickupCreateTaskAi } from '../src/lib/actions/tasks/clickup-create-task';
import { createClickupSubtask } from '../src/lib/actions/tasks/create-subtask';
import { createClickupTask } from '../src/lib/actions/tasks/create-task';
import { mockClickUp, runAction } from './clickup-test-helpers';

const CREATE_STEPS = [
  ['Create Task', createClickupTask],
  ['Create Subtask', createClickupSubtask],
  ['Create Task (AI)', clickupCreateTaskAi],
] as const;
const ZONES = ['America/New_York', 'UTC', 'Pacific/Auckland'];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1950: a date without a time keeps its calendar day in the ClickUp user time zone', () => {
  it.each(CREATE_STEPS.flatMap(([name, action]) => ZONES.map((zone) => [name, zone, action] as const)))(
    '%s in %s',
    async (_name, timezone, action) => {
      const calls = mockClickUp((call) =>
        call.path === 'user' ? { user: { id: 1, timezone } } : { id: 'task1' }
      );
      await runAction(action, {
        list_id: 'l1',
        task_id: 'p1',
        name: 'Demo',
        due_date: '2026-03-10T00:00:00.000Z',
        due_date_time: false,
        start_date: '2026-03-10T00:00:00.000Z',
        start_date_time: false,
      });
      const body = calls.find((call) => call.method === 'POST')?.body;
      expect(dayIn(timezone, body?.['due_date'])).toBe('2026-03-10');
      expect(dayIn(timezone, body?.['start_date'])).toBe('2026-03-10');
    }
  );
});

describe('PIE-1937: an agent date with a time keeps the time when the switch is left out', () => {
  it.each(['due_date', 'start_date'])('%s', async (field) => {
    const calls = mockClickUp((call) =>
      call.path === 'user' ? { user: { id: 1, timezone: 'UTC' } } : { id: 'task1' }
    );
    await runAction(clickupCreateTaskAi, { list_id: 'l1', name: 'Demo', [field]: '2026-03-10T15:00:00.000Z' });
    const body = calls.find((call) => call.method === 'POST')?.body;
    expect(body?.[field]).toBe(Date.UTC(2026, 2, 10, 15));
    expect(body?.[`${field}_time`]).toBe(true);
  });
});

function dayIn(timeZone: string, epoch: unknown): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(Number(epoch))
  );
}
