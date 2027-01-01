import { Store, TriggerStrategy, createTrigger } from '@activepieces/pieces-framework';
import { workelAuth } from '../auth';
import { WorkelTask, workelClient } from '../common/client';
import { workelProps } from '../common/props';
import { workelTaskPolling } from './task-polling';

export const taskCompleted = createTrigger({
  auth: workelAuth,
  name: 'task_completed',
  displayName: 'Task Completed',
  description: 'Triggers when a task is marked complete (moved to a done column).',
  type: TriggerStrategy.POLLING,
  props: {
    project_id: workelProps.project({ required: false, description: 'Leave empty to watch every project.' }),
  },
  sampleData: {
    ...workelTaskPolling.sample,
    completed: true,
    progress: 100,
    column_name: 'Done',
    column_is_done: true,
  },
  async onEnable(context) {
    if (context.isRepublish && (await readState(context.store)) !== null) {
      return;
    }
    const startedAt = Date.now();
    const alreadyCompleted = await workelClient.paginate<WorkelTask>({
      apiKey: context.auth.secret_text,
      path: '/tasks',
      query: { project_id: context.propsValue.project_id, completed: true },
      maxItems: MAX_SEEN,
    });
    await context.store.put<CompletedState>(STATE_KEY, {
      lastPollMs: startedAt,
      seen: alreadyCompleted.map((task) => task.id),
    });
  },
  async onDisable(context) {
    await context.store.delete(STATE_KEY);
  },
  async test(context) {
    const tasks = await workelTaskPolling.tasksUpdatedSince({
      apiKey: context.auth.secret_text,
      projectId: context.propsValue.project_id,
      sinceMs: 0,
      completed: true,
    });
    return tasks.map(workelClient.flattenTask);
  },
  async run(context) {
    const now = Date.now();
    const state = (await readState(context.store)) ?? { lastPollMs: now, seen: [] };
    const tasks = await workelTaskPolling.tasksUpdatedSince({
      apiKey: context.auth.secret_text,
      projectId: context.propsValue.project_id,
      sinceMs: state.lastPollMs,
      completed: true,
    });

    const seen = new Set(state.seen);
    const fresh = tasks.filter((task) => !seen.has(task.id));
    const nextSeen = [...state.seen, ...fresh.map((task) => task.id)].slice(-MAX_SEEN);
    await context.store.put<CompletedState>(STATE_KEY, { lastPollMs: now, seen: nextSeen });

    return fresh.map(workelClient.flattenTask);
  },
});

async function readState(store: Store): Promise<CompletedState | null> {
  return (await store.get<CompletedState>(STATE_KEY)) ?? null;
}

const STATE_KEY = 'workel_task_completed_state';
const MAX_SEEN = 5000;

type CompletedState = {
  lastPollMs: number;
  seen: string[];
};
