import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { microsoft365PlannerAuth } from '../auth';
import { microsoft365PlannerApi } from '../common/api';
import { microsoft365PlannerProps } from '../common/props';
import { microsoft365PlannerUtils } from '../common/utils';
import { microsoft365PlannerSuccessOutputSchema } from '../output-schemas';

export const updateTaskAction = createAction({
  auth: microsoft365PlannerAuth,
  name: 'updateTask',
  outputSchema: microsoft365PlannerSuccessOutputSchema,
  classification: 'WRITE',
  displayName: 'Update Task',
  description: "Change a task's title, assignees, dates or progress.",
  audience: 'human',
  aiMetadata: {
    description: 'Updates fields on an existing Planner task identified by task ID, such as title, assignees, due/start dates, priority, and percent complete. Use to edit a task; only provided fields are changed. Idempotent: applying the same field values repeatedly leaves the task in the same end state.',
    idempotent: true,
  },
  props: {
    planId: microsoft365PlannerProps.planId({ required: true }),
    id: microsoft365PlannerProps.taskId({ required: true }),
    info: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      placeholder: 'Prepare the quarterly report',
      required: false,
    }),
    assignments: microsoft365PlannerProps.assignments({
      required: false,
      description: 'People to add. Current assignees stay assigned.',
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
      key: 'target',
      display: 'section',
      label: 'Task to Update',
      icon: 'inbox',
      props: ['planId', 'id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: ['info', 'title', 'assignments'],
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
    const { planId: _planId, id, info: _info, ...updateParams } = propsValue;
    if (!id) {
      throw new Error('Task ID is required to update a task.');
    }
    const formattedParams = {
      ...updateParams,
      assignments: updateParams.assignments
        ? microsoft365PlannerUtils.assignmentsFor({
            userIds: updateParams.assignments,
          })
        : undefined,
      dueDateTime: updateParams.dueDateTime
        ? new Date(updateParams.dueDateTime).toISOString()
        : undefined,
      startDateTime: updateParams.startDateTime
        ? new Date(updateParams.startDateTime).toISOString()
        : undefined,
    };
    return await microsoft365PlannerApi.updateTask({
      auth,
      id,
      ...formattedParams,
    });
  },
});
