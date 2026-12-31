import { Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { clickupCommon, callClickUpApi } from '../../common';
import { clickupAuth } from '../../auth';
import { createTaskCommentOutputSchema } from '../../output-schemas';

export const clickupCreateTaskComment = createAction({
  auth: clickupAuth,
  name: 'clickup_create_task_comment',
  classification: 'WRITE',
  description: 'Creates a comment on a task in ClickUp',
  audience: 'ai',
  aiMetadata: {
    description:
      'Post a new comment on a ClickUp task identified by its task ID. Use this to add a plain-text note to a task; to read existing comments and their replies use Get Task Comments. Each call adds a distinct comment, so it is not idempotent; if no assignee is given the comment is not assigned to anyone.',
    idempotent: false,
  },
  displayName: 'Create Task Comment',
  outputSchema: createTaskCommentOutputSchema,
  props: {
    workspace_id: clickupCommon.workspace_id(),
    space_id: clickupCommon.space_id(),
    list_id: clickupCommon.list_id(),
    task_id: clickupCommon.task_id(),
    comment: Property.LongText({
      description: 'Comment to make on the task',
      displayName: 'Comment',
      required: true,
    }),
    assignee_id: clickupCommon.single_assignee_id(
      false,
      'Assignee Id',
      'Who should act on the comment. Leave empty to assign it to nobody.'
    ),
  },
  async run(configValue) {
    const { task_id, comment, assignee_id } = configValue.propsValue;

    const response = await callClickUpApi(
      HttpMethod.POST,
      `task/${task_id}/comment`,
      getAccessTokenOrThrow(configValue.auth),
      {
        comment_text: comment,
        ...clickupCommon.withoutEmptyValues({ assignee: assignee_id }),
        notify_all: true,
      }
    );

    return response.body;
  },
});
