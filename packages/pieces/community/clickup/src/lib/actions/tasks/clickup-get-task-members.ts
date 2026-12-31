import { Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';

import { callClickUpApi } from '../../common';
import { clickupAuth } from '../../auth';
import { membersOutputSchema } from '../../output-schemas';

export const clickupGetTaskMembersAi = createAction({
  auth: clickupAuth,
  name: 'clickup_get_task_members',
  classification: 'READ',
  description: 'List the members added directly to a task',
  audience: 'ai',
  aiMetadata: {
    description:
      'List the people added directly to a ClickUp task, identified by its task ID. Read-only and idempotent. Only people added directly are returned, not those who have access through the space, folder or workspace; use List Workspace Members to find everyone.',
    idempotent: true,
  },
  displayName: 'Get Task Members',
  outputSchema: membersOutputSchema,
  props: {
    task_id: Property.ShortText({
      displayName: 'Task ID',
      description:
        'The ID of the task to list members for. Custom task IDs such as DEV-42 are not accepted.',
      required: true,
    }),
  },
  async run(configValue) {
    const { task_id } = configValue.propsValue;
    const response = await callClickUpApi(
      HttpMethod.GET,
      `task/${task_id}/member`,
      getAccessTokenOrThrow(configValue.auth),
      undefined
    );

    return response.body;
  },
});
