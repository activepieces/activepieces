import { motionAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import {
  BASE_URL,
  projectId,
  statusId,
  userId,
  workspaceId,
} from '../common/props';
import {
  httpClient,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';

export const findTask = createAction({
  auth: motionAuth,
  name: 'find-task',
  classification: 'SEARCH',
  displayName: 'Find Task',
  description: 'Finds tasks in a workspace by name.',
  audience: 'both',
  aiMetadata: { description: 'Searches tasks in a Motion workspace by name, paging through all results, and optionally narrows by status, assignee, or project; set include-all-statuses to also match completed/resolved tasks. Use when an agent needs to locate a task ID before reading, updating, or moving it. Requires the workspace ID and a task name to match. Idempotent: a read-only search with no side effects.', idempotent: true },
  props: {
    workspaceId: workspaceId('Workspace'),
    name: Property.ShortText({
      displayName: 'Task Name',
      description: 'Matches tasks whose name contains this text.',
      required: true,
      placeholder: 'Quarterly report',
    }),
    status: { ...statusId, width: 'half' },
    assigneeId: { ...userId, width: 'half' },
    projectId: projectId,
    includeAllStatuses: Property.Checkbox({
      displayName: 'Include All Statuses',
      description: 'Also match completed tasks. Ignored when a Status is picked.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['workspaceId', 'name'],
    },
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'sliders',
      props: ['status', 'assigneeId', 'projectId', 'includeAllStatuses'],
    },
  ],
  async run(context) {
    const {
      workspaceId,
      name,
      status,
      assigneeId,
      projectId,
      includeAllStatuses,
    } = context.propsValue;

    const result = [];

    let nextCursor: string | undefined;

    const qs: QueryParams = {
      name,
      workspaceId,
    };
    if (includeAllStatuses && !status) qs['includeAllStatuses'] = 'true';
    if (status) qs['status'] = status;
    if (projectId) qs['projectId'] = projectId;
    if (assigneeId) qs['assigneeId'] = assigneeId;

    do {
      if (nextCursor) {
        qs['cursor'] = nextCursor;
      }

      const response = await httpClient.sendRequest<{
        tasks: { id: string; name: string }[];
        meta: { pageSize: number; nextCursor?: string };
      }>({
        method: HttpMethod.GET,
        url: `${BASE_URL}/tasks`,
        headers: {
          'X-API-Key': context.auth.secret_text,
        },
        queryParams: qs,
      });

      const tasks = response.body.tasks ?? [];
      result.push(...tasks);

      nextCursor = response.body.meta.nextCursor;
    } while (nextCursor);

    return {
      found: result.length > 0,
      result,
    };
  },
});
