import { Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';

import { clickupCommon, callClickUpApi } from '../../common';
import { clickupTaskBody } from '../../common/task-body';
import { clickupAuth } from '../../auth';
import { taskOutputSchema } from '../../output-schemas';

export const clickupUpdateTaskAi = createAction({
  auth: clickupAuth,
  name: 'clickup_update_task',
  classification: 'WRITE',
  description: 'Update task in a ClickUp workspace and list',
  audience: 'ai',
  aiMetadata: {
    description:
      'Modify fields of an existing ClickUp task identified by its task ID, including name, description, status, priority, and adding or removing assignees. Pick this to change multiple fields of a task you already have the ID for; for only the status use Set Task Status, and to create a new task use Create Task. Only the fields you supply are changed, so repeating the same update yields the same end state.',
    idempotent: true,
  },
  displayName: 'Update Task',
  outputSchema: taskOutputSchema,
  props: {
    workspace_id: clickupCommon.workspace_id(),
    space_id: clickupCommon.space_id(),
    list_id: clickupCommon.list_id(),
    task_id: clickupCommon.task_id(),
    name: Property.ShortText({
      description: 'The name of the task to update',
      displayName: 'Task Name',
      required: false,
    }),
    description: Property.LongText({
      description: 'The new description of the task. Send a single space to clear it.',
      displayName: 'Task Description',
      required: false,
    }),
    is_markdown: Property.Checkbox({
      description: 'Send the description as Markdown so ClickUp formats it.',
      displayName: 'Use Markdown',
      required: false,
      defaultValue: false,
    }),
    status_id: clickupCommon.status_id(),
    priority_id: clickupCommon.priority_id(),
    add_assignee: clickupCommon.assignee_id(
      false,
      'Add Assignees',
      'assignee(s) you want to add for the task'
    ),
    rem_assignee: clickupCommon.assignee_id(
      false,
      'Remove Assignees',
      'assignee(s) you want to remove from the task'
    ),
  },
  async run(configValue) {
    const response = await callClickUpApi(
      HttpMethod.PUT,
      `task/${configValue.propsValue.task_id}`,
      getAccessTokenOrThrow(configValue.auth),
      clickupTaskBody.forUpdate(configValue.propsValue)
    );

    return response.body;
  },
});
