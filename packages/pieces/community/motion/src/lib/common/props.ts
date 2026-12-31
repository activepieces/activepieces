import { DropdownOption, DropdownState, Property } from '@activepieces/pieces-framework';
import {
  HttpError,
  httpClient,
  HttpMethod,
} from '@activepieces/pieces-common';
import { motionAuth } from '../auth';

export const BASE_URL = 'https://api.usemotion.com/v1';

export const workspaceId =(displayName:string)=> Property.Dropdown({
 auth: motionAuth,

  displayName,
  refreshers: [],
  required: true,
  options: async ({ auth }) => {
    if (!auth) {
      return {
        disabled: true,
        placeholder: 'Connect Motion first',
        options: [],
      };
    }

    const response = await httpClient.sendRequest<{
      workspaces: { id: string; name: string }[];
    }>({
      method: HttpMethod.GET,
      url: `${BASE_URL}/workspaces`,
      headers: {
        'X-API-Key': auth.secret_text,
      },
    });

    return {
      disabled: false,
      options: response.body.workspaces.map((workspace) => ({
        label: workspace.name,
        value: workspace.id,
      })),
    };
  },
});

export const statusId = Property.Dropdown({
 auth: motionAuth,
  displayName: 'Status',
  refreshers: ['workspaceId'],
  required: false,
  options: async ({ auth, workspaceId }) => {
    if (!auth) {
      return {
        disabled: true,
        placeholder: 'Connect Motion first',
        options: [],
      };
    }

    if (!workspaceId) {
      return {
        disabled: true,
        placeholder: 'Select a workspace',
        options: [],
      };
    }

    const response = await httpClient.sendRequest<{ name: string }[]>({
      method: HttpMethod.GET,
      url: `${BASE_URL}/statuses`,
      headers: {
        'X-API-Key': auth.secret_text,
      },
      queryParams: {
        workspaceId: workspaceId as string,
      },
    });

    return {
      disabled: false,
      options: response.body.map((status) => ({
        label: status.name,
        value: status.name,
      })),
    };
  },
});

export const projectId = Property.Dropdown({
 auth: motionAuth,
  displayName: 'Project',
  refreshers: ['workspaceId'],
  required: false,
  options: async ({ auth, workspaceId }) => {
    if (!auth) {
      return {
        disabled: true,
        placeholder: 'Connect Motion first',
        options: [],
      };
    }

    if (!workspaceId) {
      return {
        disabled: true,
        placeholder: 'Select a workspace',
        options: [],
      };
    }

    return pagedOptions({ apiKey: auth.secret_text, workspaceId: String(workspaceId), resource: 'projects' });
  },
});

export const userId = Property.Dropdown({
 auth: motionAuth,
  displayName: 'Assignee',
  refreshers: ['workspaceId'],
  required: false,
  options: async ({ auth, workspaceId }) => {
    if (!auth) {
      return {
        disabled: true,
        placeholder: 'Connect Motion first',
        options: [],
      };
    }

    if (!workspaceId) {
      return {
        disabled: true,
        placeholder: 'Select a workspace',
        options: [],
      };
    }

    return pagedOptions({ apiKey: auth.secret_text, workspaceId: String(workspaceId), resource: 'users' });
  },
});

export const taskId = Property.Dropdown({
 auth: motionAuth,
  displayName: 'Task',
  refreshers: ['workspaceId'],
  required: true,
  options: async ({ auth, workspaceId }) => {
    if (!auth) {
      return {
        disabled: true,
        placeholder: 'Connect Motion first',
        options: [],
      };
    }

    if (!workspaceId) {
      return {
        disabled: true,
        placeholder: 'Select a workspace',
        options: [],
      };
    }

    return pagedOptions({ apiKey: auth.secret_text, workspaceId: String(workspaceId), resource: 'tasks' });
  },
});

export const priority = Property.StaticDropdown({
      displayName: 'Priority',
      required: false,
      options: {
          disabled: false,
          options: [
            { label: 'ASAP', value: 'ASAP' },
            { label: 'High', value: 'HIGH' },
            { label: 'Medium', value: 'MEDIUM' },
            { label: 'Low', value: 'LOW' },
          ],

      },
    })

async function pagedOptions({ apiKey, workspaceId, resource }: PagedOptionsParams): Promise<DropdownState<string>> {
  const options: DropdownOption<string>[] = [];
  let cursor: string | undefined;
  do {
    try {
      const response = await httpClient.sendRequest<MotionPage>({
        method: HttpMethod.GET,
        url: `${BASE_URL}/${resource}`,
        headers: { 'X-API-Key': apiKey },
        queryParams: { workspaceId, ...(cursor ? { cursor } : {}) },
      });
      options.push(...(response.body[resource] ?? []).map(({ id, name }) => ({ label: name, value: id })));
      cursor = response.body.meta?.nextCursor;
    } catch (error) {
      if (options.length > 0 && error instanceof HttpError && error.response.status === 429) {
        return { disabled: false, placeholder: 'Partial list, refresh in a minute', options };
      }
      throw error;
    }
  } while (cursor);
  return { disabled: false, options };
}

type PagedResource = 'projects' | 'users' | 'tasks';

type PagedOptionsParams = { apiKey: string; workspaceId: string; resource: PagedResource };

type MotionPage = Partial<Record<PagedResource, { id: string; name: string }[]>> & { meta?: { nextCursor?: string } };
