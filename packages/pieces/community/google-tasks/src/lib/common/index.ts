import { Property, OAuth2PropertyValue } from '@activepieces/pieces-framework';
import {
  HttpRequest,
  HttpMethod,
  AuthenticationType,
  httpClient,
  HttpError,
  HttpResponse,
} from '@activepieces/pieces-common';
import { googleTasksAuth } from '../auth';

export enum TaskStatus {
  NEEDS_ACTION = 'needsAction',
  COMPLETED = 'completed',
}

/**
 * @see https://developers.google.com/tasks/reference/rest/v1/tasklists/list#response-body
 */
export type TasksListResponse = {
  kind: string;
  etag: string;
  nextPageToken: string;
  items: TasksList[];
};

/**
 * @see https://developers.google.com/tasks/reference/rest/v1/tasklists#resource:-tasklist
 */
export type TasksList = {
  kind: string;
  id: string;
  etag: string;
  title: string;
  updated: string;
  selfLink: string;
};

/**
 * @see https://developers.google.com/tasks/reference/rest/v1/tasks#resource:-task
 */
export type Task = {
  kind: 'tasks#task';
  id?: string;
  title: string;
  status: TaskStatus;
  notes?: string;

  /**
   * *Optional* RFC 3339 timestamp of due date of the task
   */
  due?: string;

  /**
   * *Optional* RFC 3339 timestamp of completion.
   * Filled automatically if `status === 'completed'`
   */
  completed?: string;

  /**
   * RFC 3339 timestamp when the task was last updated (server-set, always present on API responses)
   */
  updated?: string;
  deleted?: boolean;
  hidden?: boolean;
};

/**
 * @see https://developers.google.com/tasks/reference/rest/v1/tasks/list#response-body
 */
export type TasksResponse = {
  kind: string;
  etag: string;
  nextPageToken?: string;
  items: Task[];
};

export const googleTasksCommon = {
  baseUrl: `https://tasks.googleapis.com`,

  /**
   * @property Target task list ID where the new task will be created
   */
  tasksList: Property.Dropdown<string,true,typeof googleTasksAuth>({
    displayName: 'Task List',
    auth: googleTasksAuth,
    refreshers: [],
    required: true,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Please connect your account first',
          options: [],
        };
      }

      const authProp: OAuth2PropertyValue = auth as OAuth2PropertyValue;
      try {
        const tasksLists = await getLists(authProp);

        if (tasksLists.length === 0) {
          return {
            disabled: false,
            options: [],
            placeholder: 'No task lists found. Create one in Google Tasks first.',
          };
        }

        return {
          disabled: false,
          options: tasksLists.map((list) => {
            return {
              label: list.title,
              value: list.id,
            };
          }),
        };
      } catch {
        return {
          disabled: true,
          options: [],
          placeholder: 'Failed to load task lists. Check your connection.',
        };
      }
    },
  }),
  title: Property.ShortText({
    displayName: 'Title',
    placeholder: 'Call the dentist',
    required: true,
  }),
  notes: Property.LongText({
    displayName: 'Notes',
    required: false,
  }),
  due: Property.DateTime({
    displayName: 'Due Date',
    description:
      'Google Tasks keeps only the date, taken in UTC; the time is ignored. Enter a plain date like 2026-10-15 so the day does not shift.',
    placeholder: '2026-10-15',
    required: false,
  }),
  completed: Property.Checkbox({
    displayName: 'Completed',
    description: 'Add the task already checked off.',
    required: false,
    defaultValue: false,
  }),
};

export async function getLists(
  authProp: OAuth2PropertyValue
): Promise<TasksList[]> {
  // docs: https://developers.google.com/tasks/reference/rest/v1/tasklists/list
  const lists: TasksList[] = [];
  let pageToken: string | undefined = undefined;
  do {
    const request: HttpRequest = {
      method: HttpMethod.GET,
      url: `${googleTasksCommon.baseUrl}/tasks/v1/users/@me/lists`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: authProp.access_token,
      },
      queryParams: {
        maxResults: '100',
        ...(pageToken ? { pageToken } : {}),
      },
    };
    const response = await httpClient.sendRequest<TasksListResponse>(request);
    lists.push(...(response.body.items ?? []));
    pageToken = response.body.nextPageToken;
  } while (pageToken);
  return lists;
}

export async function findTasks({
  auth,
  taskListId,
  params,
  limit,
  startPageToken,
  deadlineMs,
}: {
  auth: OAuth2PropertyValue;
  taskListId: string;
  params: Record<string, string>;
  limit: number;
  startPageToken?: string;
  deadlineMs: number;
}): Promise<{ tasks: Task[]; nextPageToken?: string }> {
  const tasks: Task[] = [];
  let pageToken: string | undefined = startPageToken ? startPageToken : undefined;
  let pages = 0;
  do {
    const remainingMs = deadlineMs - Date.now();
    if (pages > 0 && (pages >= MAX_FIND_PAGES || remainingMs <= 0)) {
      return { tasks, nextPageToken: pageToken };
    }
    const deadlineGoverned = pages > 0 && remainingMs <= REQUEST_TIMEOUT_MS;
    const request: HttpRequest = {
      method: HttpMethod.GET,
      url: `${googleTasksCommon.baseUrl}/tasks/v1/lists/${encodeURIComponent(String(taskListId).trim())}/tasks`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: auth.access_token,
      },
      headers: { Accept: 'application/json' },
      timeout: deadlineGoverned ? remainingMs : REQUEST_TIMEOUT_MS,
      queryParams: {
        ...params,
        maxResults: String(Math.min(MAX_PAGE_SIZE, limit - tasks.length)),
        ...(pageToken ? { pageToken } : {}),
      },
    };
    const sent = await sendWithinDeadline({
      request,
      deadlineGoverned,
      deadlineMs,
      stopOnTimeout: pages > 0,
      timeoutMessage: `Google Tasks did not answer within ${REQUEST_TIMEOUT_MS / 1000} seconds. Try again.`,
    });
    if (sent === DEADLINE_REACHED) {
      return { tasks, nextPageToken: pageToken };
    }
    pages += 1;
    tasks.push(...(sent.body.items ?? []));
    pageToken = sent.body.nextPageToken ? sent.body.nextPageToken : undefined;
  } while (pageToken && tasks.length < limit);
  return { tasks: tasks.slice(0, limit), nextPageToken: pageToken };
}

export async function getAllTasks({
  auth,
  taskListId,
  params,
  deadlineMs,
  startPageToken,
  keepPagesOnTimeout = false,
}: {
  auth: OAuth2PropertyValue;
  taskListId: string;
  params?: Record<string, string>;
  deadlineMs?: number;
  startPageToken?: string;
  keepPagesOnTimeout?: boolean;
}): Promise<{ tasks: Task[]; complete: boolean; nextPageToken?: string }> {
  const tasks: Task[] = [];
  let pageToken: string | undefined = startPageToken ? startPageToken : undefined;
  let pages = 0;
  do {
    const remainingMs =
      deadlineMs === undefined ? REQUEST_TIMEOUT_MS : deadlineMs - Date.now();
    if (remainingMs <= 0) {
      return { tasks, complete: false, nextPageToken: pageToken };
    }
    const request: HttpRequest = {
      method: HttpMethod.GET,
      url: `${googleTasksCommon.baseUrl}/tasks/v1/lists/${encodeURIComponent(String(taskListId).trim())}/tasks`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: auth.access_token,
      },
      headers: { Accept: 'application/json' },
      timeout: Math.min(REQUEST_TIMEOUT_MS, remainingMs),
      queryParams: {
        ...params,
        maxResults: String(MAX_PAGE_SIZE),
        ...(pageToken ? { pageToken } : {}),
      },
    };
    const deadlineGoverned = deadlineMs !== undefined && remainingMs <= REQUEST_TIMEOUT_MS;
    const sent = await sendWithinDeadline({
      request,
      deadlineGoverned,
      deadlineMs,
      stopOnTimeout: keepPagesOnTimeout && pages > 0,
      timeoutMessage: `Google Tasks did not answer within ${REQUEST_TIMEOUT_MS / 1000} seconds. Try again.`,
    });
    if (sent === DEADLINE_REACHED) {
      return { tasks, complete: false, nextPageToken: pageToken };
    }
    pages += 1;
    tasks.push(...(sent.body.items ?? []));
    pageToken = sent.body.nextPageToken;
  } while (pageToken);
  return { tasks, complete: true };
}

async function sendWithinDeadline({
  request,
  deadlineGoverned,
  deadlineMs,
  stopOnTimeout = false,
  timeoutMessage,
}: {
  request: HttpRequest;
  deadlineGoverned: boolean;
  deadlineMs?: number;
  stopOnTimeout?: boolean;
  timeoutMessage?: string;
}): Promise<HttpResponse<TasksResponse> | typeof DEADLINE_REACHED> {
  try {
    return await httpClient.sendRequest<TasksResponse>(request);
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    const timedOut = isAbort({ error });
    if (
      deadlineGoverned &&
      deadlineMs !== undefined &&
      (timedOut || Date.now() >= deadlineMs)
    ) {
      return DEADLINE_REACHED;
    }
    if (timedOut && stopOnTimeout) {
      return DEADLINE_REACHED;
    }
    if (timedOut && timeoutMessage !== undefined) {
      throw new Error(timeoutMessage, { cause: error });
    }
    throw error;
  }
}

function isAbort({ error }: { error: unknown }): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export async function createTask(
  authProp: OAuth2PropertyValue,
  taskListId: string,
  task: Task
) {
  const request: HttpRequest = {
    method: HttpMethod.POST,
    url: `${googleTasksCommon.baseUrl}/tasks/v1/lists/${encodeURIComponent(String(taskListId).trim())}/tasks`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: authProp.access_token,
    },
    body: task,
  };

  return httpClient.sendRequest(request);
}

const REQUEST_TIMEOUT_MS = 20_000;
const MAX_PAGE_SIZE = 100;
const MAX_FIND_PAGES = 20;
const DEADLINE_REACHED = 'deadline_reached';
