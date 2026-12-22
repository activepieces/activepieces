import { createAction, Property } from '@activepieces/pieces-framework';
import { microsoft365PlannerAuth } from '../auth';
import { microsoft365PlannerApi } from '../common/api';
import { microsoft365PlannerProps } from '../common/props';
import { microsoft365PlannerUtils } from '../common/utils';
import { microsoft365PlannerCreatedTaskOutputSchema } from '../output-schemas';

export const createTaskAction = createAction({
  auth: microsoft365PlannerAuth,
  name: 'createTask',
  outputSchema: microsoft365PlannerCreatedTaskOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Task',
  description: 'Create a task in a plan, with assignees, dates and priority.',
  audience: 'human',
  aiMetadata: {
    description: 'Creates a new task in a Planner plan, optionally placing it in a bucket and setting assignees, due/start dates, priority, and percent complete. Use to add work items to a plan. Each call creates a separate task, so it is not idempotent.',
    idempotent: false,
  },
  props: {
    planId: microsoft365PlannerProps.planId({ required: true }),
    bucketId: microsoft365PlannerProps.bucketId({
      required: false,
      description: 'Leave empty to add the task without a bucket.',
    }),
    title: Property.ShortText({
      displayName: 'Title',
      placeholder: 'Prepare the quarterly report',
      required: true,
    }),
    assignments: microsoft365PlannerProps.assignments({
      required: false,
    }),
    startDateTime: Property.DateTime({
      displayName: 'Start Date',
      required: false,
      width: 'half',
    }),
    dueDateTime: Property.DateTime({
      displayName: 'Due Date',
      required: false,
      width: 'half',
    }),
    percentComplete: Property.Number({
      displayName: 'Percent Complete',
      description: '100 marks the task complete.',
      required: false,
      width: 'half',
    }),
    priority: Property.Number({
      displayName: 'Priority',
      description: 'Urgent 1, Important 3, Medium 5, Low 9.',
      required: false,
      width: 'half',
    }),
  },
  propertyGroups: [
    {
      key: 'where',
      display: 'section',
      label: 'Where',
      icon: 'inbox',
      props: ['planId', 'bucketId'],
    },
    {
      key: 'task',
      display: 'section',
      label: 'Task',
      icon: 'text',
      props: ['title', 'assignments'],
    },
    {
      key: 'schedule',
      display: 'section',
      label: 'Schedule',
      icon: 'calendar',
      props: ['startDateTime', 'dueDateTime'],
    },
    {
      key: 'progress',
      display: 'section',
      label: 'Progress',
      icon: 'sliders',
      props: ['percentComplete', 'priority'],
    },
  ],
  async run({ auth, propsValue }) {
    const taskParams = {
      ...propsValue,
      assignments: propsValue.assignments
        ? microsoft365PlannerUtils.assignmentsFor({
            userIds: propsValue.assignments,
          })
        : undefined,
      dueDateTime: propsValue.dueDateTime
        ? new Date(propsValue.dueDateTime).toISOString()
        : undefined,
      startDateTime: propsValue.startDateTime
        ? new Date(propsValue.startDateTime).toISOString()
        : undefined,
    };
    return await microsoft365PlannerApi.createTask({
      auth,
      ...taskParams,
    });
  },
});
