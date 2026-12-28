import { Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { callClickUpApi, clickupCommon } from '../../common';
import { clickUpRateLimit } from '../../common/rate-limit';
import { clickupAuth } from '../../auth';
import { taskOutputSchema } from '../../output-schemas';

export const getClickupTaskByName = createAction({
  auth: clickupAuth,
  name: 'get_task_by_name',
  classification: 'READ',
  description: 'Find a task in a list by its exact name.',
  audience: 'both',
  aiMetadata: { description: 'Look up a single ClickUp task by its exact name within a specific list, including closed tasks, subtasks and tasks shared from other lists. An open top-level task is preferred when several share the name. Only the first 10,000 tasks of the list are searched. Pick this when you know a task name but not its ID; use Get Task if you already have the ID. Read-only and idempotent; matching is exact and case-sensitive, and it errors if no task with that name exists in the list.', idempotent: true },
  displayName: 'Get Task by Name',
  props: {
    workspace_id: clickupCommon.workspace_id(),
    space_id: clickupCommon.space_id(),
    list_id: clickupCommon.list_id(),
    task_name: Property.ShortText({
      description: 'Must match exactly, including capital letters. The first 10,000 tasks of the list are searched.',
      displayName: 'Task Name',
      placeholder: 'e.g. Prepare the launch checklist',
      required: true,
    }),
  },
  outputSchema: taskOutputSchema,
  async run(configValue) {
    const { list_id, task_name } = configValue.propsValue;
    const task = await findTask({
      accessToken: getAccessTokenOrThrow(configValue.auth),
      listId: String(list_id),
      name: task_name,
      page: 0,
      fallback: undefined,
    });
    if (!task) {
      throw new Error(
        `Task with name "${task_name}" not found in the first ${(
          MAX_PAGES * PAGE_SIZE
        ).toLocaleString('en-US')} tasks of list "${list_id}".`
      );
    }
    return task;
  },
});

async function findTask({
  accessToken,
  listId,
  name,
  page,
  fallback,
}: {
  accessToken: string;
  listId: string;
  name: string;
  page: number;
  fallback: ListedTask | undefined;
}): Promise<ListedTask | undefined> {
  const { tasks, isLastPage } = await readPage({
    accessToken,
    listId,
    page,
  });
  const matches = tasks.filter((task) => task.name === name);
  const openTask = matches.find((task) => isOpenListTask({ task, listId }));
  if (openTask) {
    return openTask;
  }
  const nextFallback = fallback ?? matches[0];
  if (isLastPage || page + 1 >= MAX_PAGES) {
    return nextFallback;
  }
  return findTask({
    accessToken,
    listId,
    name,
    page: page + 1,
    fallback: nextFallback,
  });
}

async function readPage({
  accessToken,
  listId,
  page,
}: {
  accessToken: string;
  listId: string;
  page: number;
}): Promise<{ tasks: ListedTask[]; isLastPage: boolean }> {
  const { body } = await clickUpRateLimit.retry({
    request: () =>
      callClickUpApi<{ tasks?: ListedTask[]; last_page?: boolean }>(
        HttpMethod.GET,
        `list/${listId}/task`,
        accessToken,
        undefined,
        {
          page: String(page),
          limit: String(PAGE_SIZE),
          include_closed: 'true',
          subtasks: 'true',
          include_timl: 'true',
        }
      ),
  });
  const tasks = body.tasks ?? [];
  return { tasks, isLastPage: tasks.length === 0 || body.last_page === true };
}

function isOpenListTask({
  task,
  listId,
}: {
  task: ListedTask;
  listId: string;
}): boolean {
  return (
    task.status?.type !== 'closed' &&
    !task.parent &&
    (!task.list || task.list.id === listId)
  );
}

const PAGE_SIZE = 100;
const MAX_PAGES = 100;

type ListedTask = {
  id: string;
  name: string;
  parent?: string | null;
  status?: { type?: string };
  list?: { id: string };
};
