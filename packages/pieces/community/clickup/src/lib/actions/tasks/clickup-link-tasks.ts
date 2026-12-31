import { Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';

import { callClickUpApi } from '../../common';
import { clickupAuth } from '../../auth';
import { taskWrapperOutputSchema } from '../../output-schemas';

export const clickupLinkTasksAi = createAction({
  auth: clickupAuth,
  name: 'clickup_link_tasks',
  classification: 'WRITE',
  description: 'Link two tasks together',
  audience: 'ai',
  aiMetadata: {
    description:
      'Create a non-dependency link between two ClickUp tasks (a simple association, not a blocking relationship). For a blocking/depends-on relationship use Add Task Dependency instead; to remove a link use Unlink Tasks. Re-linking already-linked tasks is a no-op, so it is idempotent.',
    idempotent: true,
  },
  displayName: 'Link Tasks',
  outputSchema: taskWrapperOutputSchema,
  props: {
    task_id: Property.ShortText({
      displayName: 'Task ID',
      description: 'The ID of the first task. Custom task IDs such as DEV-42 are not accepted.',
      required: true,
    }),
    links_to: Property.ShortText({
      displayName: 'Links To Task ID',
      description: 'The ID of the task to link to. Custom task IDs such as DEV-42 are not accepted.',
      required: true,
    }),
  },
  async run(configValue) {
    const { task_id, links_to } = configValue.propsValue;
    const response = await callClickUpApi(
      HttpMethod.POST,
      `task/${task_id}/link/${links_to}`,
      getAccessTokenOrThrow(configValue.auth),
      {}
    );

    return response.body;
  },
});
