import { createAction, Property } from '@activepieces/pieces-framework';
import { OAuth2PropertyValue } from '@activepieces/pieces-framework';
import {
  HttpMethod,
  AuthenticationType,
  HttpError,
  httpClient,
} from '@activepieces/pieces-common';
import { googleTasksCommon } from '../common';
import { googleTasksAuth } from '../auth';
import { googleTasksDeleteTaskOutputSchema } from '../output-schemas';

export const googleTasksDeleteTaskAction = createAction({
  auth: googleTasksAuth,
  name: 'delete_task',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Task',
  description:
    'Permanently delete a task by ID. A task assigned from Google Docs or Chat is also deleted there.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Delete a task by id. Idempotent — deleting an already-removed task succeeds (converges to absent); a task list id that does not exist fails with an error naming it. Pass the list the task is in (tasks_list from the Find Tasks call that returned it): with another existing list Google answers not found, the step returns alreadyAbsent true and the task stays in its own list. Deleting a task assigned from Google Docs or a Chat space (assignmentInfo set in Find Tasks) also deletes the original task in that Doc or space.',
    idempotent: true,
  },
  outputSchema: googleTasksDeleteTaskOutputSchema,
  props: {
    tasks_list: googleTasksCommon.tasksList,
    task_id: Property.ShortText({
      displayName: 'Task ID',
      description:
        'The ID of the task to delete. Obtain the id from Find Tasks.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const authProp = auth as OAuth2PropertyValue;
    const { tasks_list, task_id } = propsValue;

    try {
      await httpClient.sendRequest({
        method: HttpMethod.DELETE,
        url: `${googleTasksCommon.baseUrl}/tasks/v1/lists/${encodeURIComponent(String(tasks_list).trim())}/tasks/${encodeURIComponent(String(task_id).trim())}`,
        authentication: {
          type: AuthenticationType.BEARER_TOKEN,
          token: authProp.access_token,
        },
      });
    } catch (error) {
      if (!isNotFound({ error })) {
        throw error;
      }
      await assertListExists({ auth: authProp, taskListId: tasks_list });
      return { deleted: true, alreadyAbsent: true };
    }

    return { deleted: true, alreadyAbsent: false };
  },
});

async function assertListExists({
  auth,
  taskListId,
}: {
  auth: OAuth2PropertyValue;
  taskListId: string;
}): Promise<void> {
  try {
    await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${googleTasksCommon.baseUrl}/tasks/v1/users/@me/lists/${encodeURIComponent(String(taskListId).trim())}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: auth.access_token,
      },
    });
  } catch (error) {
    if (isNotFound({ error })) {
      throw new Error(
        `Task list "${taskListId}" was not found in this Google account. Choose a task list from the dropdown or get its id from List Task Lists.`,
        { cause: error },
      );
    }
    throw error;
  }
}

function isNotFound({ error }: { error: unknown }): boolean {
  return error instanceof HttpError && error.response.status === 404;
}
