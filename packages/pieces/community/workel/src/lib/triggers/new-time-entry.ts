import {
  AppConnectionValueForAuthProperty,
  StaticPropsValue,
  TriggerStrategy,
  createTrigger,
} from '@activepieces/pieces-framework';
import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import { workelAuth } from '../auth';
import { WorkelTimeEntry, workelClient } from '../common/client';
import { workelProps } from '../common/props';

const props = {
  project_id: workelProps.project({ required: false, description: 'Leave empty to watch every project.' }),
};

const polling: Polling<AppConnectionValueForAuthProperty<typeof workelAuth>, StaticPropsValue<typeof props>> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue, lastFetchEpochMS }) => {
    const isSample = lastFetchEpochMS <= 0;
    const now = Date.now();
    const entries = await workelClient.paginate<WorkelTimeEntry>({
      apiKey: auth.secret_text,
      path: '/time-entries',
      query: {
        project_id: propsValue.project_id,
        from: new Date((isSample ? now : lastFetchEpochMS) - LOOKBACK_MS).toISOString(),
        to: new Date(now + DAY_MS).toISOString(),
      },
      maxItems: isSample ? 10 : 2000,
    });
    return entries
      .filter((entry) => !entry.running)
      .map((entry) => ({
        epochMilliSeconds: Math.max(
          workelClient.parseEpochMs(entry.created_at) || 0,
          workelClient.parseEpochMs(entry.ended_at) || 0
        ),
        data: entry,
      }))
      .filter((item) => item.epochMilliSeconds > 0);
  },
};

export const newTimeEntry = createTrigger({
  auth: workelAuth,
  name: 'new_time_entry',
  displayName: 'New Time Entry',
  description: 'Triggers when time is logged on a task (running timers are skipped until they are stopped).',
  type: TriggerStrategy.POLLING,
  props,
  sampleData: {
    id: '2f3e4d5c-6b7a-4980-a1b2-c3d4e5f6a7b8',
    task_id: '9b1f3a52-7c1e-4d2b-9f0e-1a2b3c4d5e6f',
    project_id: '4e2c9d10-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
    user: { id: 'c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f', name: 'Alex Rivera' },
    started_at: '2026-12-02T13:00:00Z',
    ended_at: '2026-12-02T14:30:00Z',
    duration_seconds: 5400,
    running: false,
    billable: true,
    note: 'Client call and follow-up notes',
    source: 'manual',
    created_at: '2026-12-02T14:31:05Z',
    updated_at: '2026-12-02T14:31:05Z',
  },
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

const DAY_MS = 24 * 60 * 60 * 1000;
const LOOKBACK_MS = 30 * DAY_MS;
