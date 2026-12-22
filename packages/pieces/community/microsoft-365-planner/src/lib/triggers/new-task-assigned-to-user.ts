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
import { microsoft365PlannerProps } from '../common/props';
import { microsoft365PlannerTaskOutputSchema } from '../output-schemas';

const props = {
  info: Property.MarkDown({
    value: 'Fires for tasks assigned to the connected account.',
    variant: MarkdownVariant.INFO,
  }),
  planId: microsoft365PlannerProps.planId({ required: true }),
};

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof microsoft365PlannerAuth>,
  StaticPropsValue<typeof props>
> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue: { planId } }) => {
    if (!planId) {
      return [];
    }
    const user = await microsoft365PlannerApi.getUser({ auth });
    if (!user || !user.id) {
      throw new Error('Unable to fetch authenticated user details.');
    }
    const items = await microsoft365PlannerApi.listAllTasks({ auth, planId });
    return items
      .filter((item) => {
        const userId = String(user.id);
        return (
          item.assignments &&
          Object.prototype.hasOwnProperty.call(item.assignments, userId)
        );
      })
      .map((item) => ({
        epochMilliSeconds: dayjs(
          assignedDateTimeOf({
            assignments: item.assignments,
            userId: String(user.id),
          }) ?? item.createdDateTime,
        ).valueOf(),
        data: item,
      }));
  },
};

function assignedDateTimeOf({
  assignments,
  userId,
}: {
  assignments: object | null | undefined;
  userId: string;
}): string | undefined {
  const entry: unknown = Reflect.get(assignments ?? {}, userId);
  if (typeof entry !== 'object' || entry === null) {
    return undefined;
  }
  const assignedDateTime: unknown = Reflect.get(entry, 'assignedDateTime');
  return typeof assignedDateTime === 'string' ? assignedDateTime : undefined;
}

export const newTaskAssignedToUserTrigger = createTrigger({
  auth: microsoft365PlannerAuth,
  name: 'newTaskAssignedToUser',
  outputSchema: microsoft365PlannerTaskOutputSchema,
  classification: 'READ',
  displayName: 'New Task Assigned to User',
  description:
    'Fires when a task in the plan is assigned to you.',
  aiMetadata: {
    description: 'Fires when a task within a specified Planner plan is assigned to the authenticated (connected) user. Polls periodically and emits each new task in that plan where the current user is among the assignees.',
  },
  props,
  sampleData: {
    '@odata.etag': 'W/"JzEtVGFzayAgQEBAffEBAQEBAQEBARCc="',
    planId: 's58lztas2UyCXSffEjnlVRgWUAFMLw',
    bucketId: 'xZ2RCz88uE6BffffftN-0TKffPGUAB-pQ',
    title: 'test task 123',
    orderHint: '8584411578775238762',
    assigneePriority: '',
    percentComplete: 0,
    startDateTime: null,
    createdDateTime: '2025-10-14T13:36:47.953708Z',
    dueDateTime: null,
    hasDescription: false,
    previewType: 'automatic',
    completedDateTime: null,
    referenceCount: 0,
    checklistItemCount: 0,
    activeChecklistItemCount: 0,
    conversationThreadId: null,
    priority: 5,
    id: 'wvG9lNxhuUO2JuedF9-rimUAFsBA',
    completedBy: null,
    createdBy: {
      user: {
        displayName: null,
        id: '90b3720d-f459-42c1-a02e-6471a1ecb068',
      },
      application: {
        displayName: null,
        id: '5ea0744c-62fa-4a19-99be-99f0869d3182',
      },
    },
    appliedCategories: {},
    assignments: {
      '90b3720d-f459-42c1-a02e-6471a1ecb068': {
        '@odata.type': '#microsoft.graph.plannerAssignment',
        assignedDateTime: '2025-10-14T13:40:12.1234567Z',
        orderHint: '8584411578775238762',
        assignedBy: {
          user: {
            displayName: null,
            id: '90b3720d-f459-42c1-a02e-6471a1ecb068',
          },
        },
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
