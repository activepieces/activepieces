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

export const clickupCreateTaskAi = createAction({
  auth: clickupAuth,
  name: 'clickup_create_task',
  classification: 'WRITE',
  description: 'Create a new task in a ClickUp workspace and list',
  audience: 'ai',
  aiMetadata: {
    description:
      'Create a new top-level task in a ClickUp list, with optional status, priority, assignees, description, dates, time estimate, and custom fields. Pick this for a standalone task; for setting only the status of an existing task use Set Task Status, and to modify other fields of an existing task use Update Task. Each call creates a new task, so retries duplicate it.',
    idempotent: false,
  },
  displayName: 'Create Task',
  outputSchema: taskOutputSchema,
  props: {
    workspace_id: clickupCommon.workspace_id(),
    space_id: clickupCommon.space_id(),
    list_id: clickupCommon.list_id(),
    name: Property.ShortText({
      description: 'The name of task',
      displayName: 'Name',
      required: true,
    }),
    status_id: clickupCommon.status_id(),
    priority_id: clickupCommon.priority_id(),
    assignee_id: clickupCommon.assignee_id(
      false,
      'Assignee Id',
      'ID of assignee for Clickup Task'
    ),
    description: Property.LongText({
      description: 'The description of task',
      displayName: 'Description',
      required: false,
    }),
    is_markdown: Property.Checkbox({
      description: 'Is the description in markdown format',
      displayName: 'Is Markdown',
      required: false,
      defaultValue: false,
    }),
    due_date: Property.DateTime({
      description: 'The due date of the task',
      displayName: 'Due Date',
      required: false,
    }),
    due_date_time: Property.StaticDropdown<string, false>({
      displayName: 'Due Date Time',
      description:
        'Whether to keep the time of day of the due date. Answer Yes whenever a time is meant. Empty: the time is kept, except 00:00 UTC, which counts as no time.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
    }),
    start_date: Property.DateTime({
      description: 'The start date of the task',
      displayName: 'Start Date',
      required: false,
    }),
    start_date_time: Property.StaticDropdown<string, false>({
      displayName: 'Start Date Time',
      description:
        'Whether to keep the time of day of the start date. Answer Yes whenever a time is meant. Empty: the time is kept, except 00:00 UTC, which counts as no time.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
    }),
    time_estimate: Property.Number({
      description: 'The time estimate for the task in milliseconds',
      displayName: 'Time Estimate',
      required: false,
    }),
    check_required_custom_fields: Property.Checkbox({
      description: 'Re-enable required custom fields validation for the task',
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
