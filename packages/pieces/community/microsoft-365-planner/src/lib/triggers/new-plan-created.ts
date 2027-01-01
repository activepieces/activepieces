import {
  DedupeStrategy,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common';
import {
  AppConnectionValueForAuthProperty,
  createTrigger,
  MarkdownVariant,
  Property,
  StaticPropsValue,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import dayjs from 'dayjs';
import { microsoft365PlannerAuth } from '../auth';
import { microsoft365PlannerApi } from '../common/api';
import { microsoft365PlannerPlanOutputSchema } from '../output-schemas';

const props = {
  info: Property.MarkDown({
    value: 'Checks the plans the connected account is a member of.',
    variant: MarkdownVariant.INFO,
  }),
};

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof microsoft365PlannerAuth>,
  StaticPropsValue<typeof props>
> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth }) => {
    const items = await microsoft365PlannerApi.listAllPlans({
      auth,
    });
    return items.map((item) => ({
      epochMilliSeconds: dayjs(item.createdDateTime).valueOf(),
      data: item,
    }));
  },
};

export const newPlanCreatedTrigger = createTrigger({
  auth: microsoft365PlannerAuth,
  name: 'newPlanCreated',
  outputSchema: microsoft365PlannerPlanOutputSchema,
  classification: 'READ',
  displayName: 'New Plan Created',
  description: 'Fires when a plan you are a member of is created.',
  aiMetadata: {
    description: 'Fires when a new plan is created in Microsoft 365 Planner across the authenticated user\'s accessible plans. Polls periodically and emits each newly created plan.',
  },
  props,
  sampleData: {
    '@odata.etag': 'W/"JzEtUGxhbiAgQEBAQEBAQEBAQEBAQEBAWCc="',
    id: 'xqQg5FS2LkCp935s-FIFm2QAFkHM',
    title: 'Marketing Launch',
    owner: 'e0bb8b36-9d5c-4c64-9ab8-0f6e2f3a7c11',
    container: {
      containerId: 'e0bb8b36-9d5c-4c64-9ab8-0f6e2f3a7c11',
      type: 'group',
      url: 'https://graph.microsoft.com/v1.0/groups/e0bb8b36-9d5c-4c64-9ab8-0f6e2f3a7c11',
    },
    createdDateTime: '2025-10-14T13:36:47.953708Z',
    createdBy: {
      user: {
        displayName: null,
        id: '90b3720d-f459-42c1-a02e-6471a1ecb068',
      },
    },
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    return await pollingHelper.test(polling, context);
  },
  async onEnable(context) {
    await pollingHelper.onEnable(polling, context);
  },

  async onDisable(context) {
    await pollingHelper.onDisable(polling, context);
  },

  async run(context) {
    return await pollingHelper.poll(polling, context);
  },
});
