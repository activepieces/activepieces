import {
  AppConnectionValueForAuthProperty,
  StaticPropsValue,
  TriggerStrategy,
  createTrigger,
} from '@activepieces/pieces-framework';
import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import { workelAuth } from '../auth';
import { workelClient } from '../common/client';
import { workelProps } from '../common/props';
import { workelTaskPolling } from './task-polling';

const props = {
  project_id: workelProps.project({ required: false, description: 'Leave empty to watch every project.' }),
};

const polling: Polling<AppConnectionValueForAuthProperty<typeof workelAuth>, StaticPropsValue<typeof props>> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue, lastFetchEpochMS }) => {
    const tasks = await workelTaskPolling.tasksUpdatedSince({
      apiKey: auth.secret_text,
      projectId: propsValue.project_id,
      sinceMs: lastFetchEpochMS,
    });
    return tasks
      .map((task) => ({
        epochMilliSeconds: workelClient.parseEpochMs(task.updated_at),
        data: workelClient.flattenTask(task),
      }))
      .filter((item) => Number.isFinite(item.epochMilliSeconds));
  },
};

export const taskUpdated = createTrigger({
  auth: workelAuth,
  name: 'task_updated',
  displayName: 'Task Created or Updated',
  description: 'Triggers when a task is created or any of its fields change.',
  type: TriggerStrategy.POLLING,
  props,
  sampleData: workelTaskPolling.sample,
  async onEnable(context) {
    await pollingHelper.onEnable(polling, context);
  },
  async onDisable(context) {
    await pollingHelper.onDisable(polling, context);
  },
  async test(context) {
    return await pollingHelper.test(polling, context);
  },
  async run(context) {
    return await pollingHelper.poll(polling, context);
  },
});
