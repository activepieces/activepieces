import {
  MarkdownVariant,
  Property,
  createAction,
} from '@activepieces/pieces-framework';
import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';

import { clickupCommon, callClickUpApi } from '../../common';
import { clickupCustomFields } from '../../common/custom-fields';
import { clickUpRateLimit } from '../../common/rate-limit';
import { clickupTaskBody } from '../../common/task-body';
import { clickupAuth } from '../../auth';
import { taskOutputSchema } from '../../output-schemas';

export const createClickupTask = createAction({
  auth: clickupAuth,
  name: 'create_task',
  classification: 'WRITE',
  description: 'Create a task in a ClickUp list.',
  audience: 'human',
  aiMetadata: { description: 'Create a new top-level task in a ClickUp list, with optional status, priority, assignees, description, dates, time estimate, and custom fields. Pick this for a standalone task; use Create Subtask to nest under a parent or Create Task From Template to inherit a template. Each call creates a new task, so it is not idempotent.', idempotent: false },
  displayName: 'Create Task',
  propertyGroups: [
    {
      key: 'location',
      display: 'section',
      label: 'Location',
      icon: 'inbox',
      props: ['workspace_id', 'space_id', 'list_id'],
    },
    {
      key: 'details',
      display: 'section',
      label: 'Task Details',
      icon: 'text',
      props: [
        'name',
        'description',
        'is_markdown',
        'assignee_id',
        'status_id',
        'priority_id',
      ],
    },
    {
      key: 'dates',
      display: 'section',
      label: 'Dates',
      icon: 'calendar',
      props: [
        'start_date',
        'due_date',
        'start_date_time',
        'due_date_time',
        'time_estimate',
      ],
    },
    {
      key: 'custom',
      display: 'section',
      label: 'List Fields',
      icon: 'sliders',
      props: [
        'custom_fields_info',
        'custom_fields',
        'check_required_custom_fields',
      ],
    },
  ],
  props: {
    workspace_id: clickupCommon.workspace_id(),
    space_id: clickupCommon.space_id(),
    list_id: clickupCommon.list_id(),
    name: Property.ShortText({
      description: 'The title people see on the task.',
      displayName: 'Task Name',
      placeholder: 'e.g. Prepare the launch checklist',
      required: true,
    }),
    status_id: clickupCommon.status_id(),
    priority_id: clickupCommon.priority_id(),
    assignee_id: clickupCommon.assignee_id(
      false,
      'Assignees',
      'People to assign the task to.'
    ),
    description: Property.LongText({
      description: 'Details shown on the task.',
      displayName: 'Description',
      required: false,
    }),
    is_markdown: Property.Checkbox({
      description: 'Send the description as Markdown so ClickUp formats it.',
      displayName: 'Use Markdown',
      required: false,
      defaultValue: false,
    }),
    due_date: Property.DateTime({
      description: 'When the task is due.',
      displayName: 'Due Date',
      required: false,
      width: 'half',
    }),
    due_date_time: Property.Checkbox({
      description: 'Keep the time of day, not just the date. Turn on whenever a time is meant.',
      displayName: 'Include Due Time',
      required: false,
      defaultValue: false,
    }),
    start_date: Property.DateTime({
      description: 'When work on the task starts.',
      displayName: 'Start Date',
      required: false,
      width: 'half',
    }),
    start_date_time: Property.Checkbox({
      description: 'Keep the time of day, not just the date. Turn on whenever a time is meant.',
      displayName: 'Include Start Time',
      required: false,
      defaultValue: false,
    }),
    time_estimate: Property.Number({
      description: 'In milliseconds, e.g. 3600000 for one hour.',
      displayName: 'Time Estimate',
      required: false,
    }),
    check_required_custom_fields: Property.Checkbox({
      description: 'Reject the task if a required custom field is empty.',
      displayName: 'Check Required Custom Fields',
      required: false,
      defaultValue: false,
    }),
    custom_fields_info: Property.MarkDown({
      value: "For dropdown fields, enter an option's name or its position, starting at 0.",
      variant: MarkdownVariant.INFO,
    }),
    custom_fields: clickupCustomFields.property(),
  },

  outputSchema: taskOutputSchema,
  async run(configValue) {
    const accessToken = getAccessTokenOrThrow(configValue.auth);

    const body = await clickupTaskBody.forCreate({
      accessToken,
      input: configValue.propsValue,
    });

    const response = await clickUpRateLimit.retry({
      request: () =>
        callClickUpApi(
          HttpMethod.POST,
          `list/${configValue.propsValue.list_id}/task`,
          accessToken,
          body
        ),
    });

    return response.body;
  },
});
