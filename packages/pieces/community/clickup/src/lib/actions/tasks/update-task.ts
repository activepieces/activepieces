import {
  MarkdownVariant,
  Property,
  createAction,
} from '@activepieces/pieces-framework';
import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';

import { clickupCommon, callClickUpApi } from '../../common';
import { clickupTaskBody } from '../../common/task-body';
import { clickupAuth } from '../../auth';
import { taskOutputSchema } from '../../output-schemas';

export const updateClickupTask = createAction({
  auth: clickupAuth,
  name: 'update_task',
  classification: 'WRITE',
  description: 'Change the name, details, status, priority or people on a task.',
  audience: 'human',
  aiMetadata: { description: 'Modify fields of an existing ClickUp task identified by its task ID, including name, description, status, priority, and adding or removing assignees. Pick this to change a task you already have the ID for; use Create Task to make a new one. Only the fields you supply are changed, so repeating the same update produces the same end state.', idempotent: false },
  displayName: 'Update Task',
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Task to Update',
      icon: 'inbox',
      props: ['workspace_id', 'space_id', 'list_id', 'task_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: [
        'changes_info',
        'name',
        'description',
        'is_markdown',
        'status_id',
        'priority_id',
      ],
    },
    {
      key: 'people',
      display: 'section',
      label: 'People',
      icon: 'users',
      props: ['add_assignee', 'rem_assignee'],
    },
  ],
  props: {
    workspace_id: clickupCommon.workspace_id(),
    space_id: clickupCommon.space_id(),
    list_id: clickupCommon.list_id(),
    task_id: clickupCommon.task_id(),
    changes_info: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      description: 'New name for the task.',
      displayName: 'Task Name',
      required: false,
    }),
    description: Property.LongText({
      description: 'New details for the task. Enter a single space to clear them.',
      displayName: 'Description',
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
      'People to add to the task.'
    ),
    rem_assignee: clickupCommon.assignee_id(
      false,
      'Remove Assignees',
      'People to take off the task.'
    ),
  },
  outputSchema: taskOutputSchema,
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
