import { Property } from '@activepieces/pieces-framework';
import { togglTrackAuth } from '../auth';
import { TogglAuthValue, togglApi } from './client';
import { TwoClient, TwoProject, TwoTag, TwoTask } from './models';

async function loadOptions<T extends number | string>({
  auth,
  missing,
  errorLabel,
  load,
}: {
  auth: TogglAuthValue | undefined;
  missing: string | null;
  errorLabel: string;
  load: (auth: TogglAuthValue) => Promise<DropdownOption<T>[]>;
}): Promise<DropdownState<T>> {
  if (!auth) {
    return {
      disabled: true,
      placeholder: 'Connect your account first',
      options: [],
    };
  }
  if (missing) {
    return { disabled: true, placeholder: missing, options: [] };
  }
  try {
    const options = await load(auth);
    return { disabled: false, options };
  } catch (error) {
    return {
      disabled: true,
      placeholder: `Error fetching ${errorLabel}: ${togglApi.errorText(error)}`,
      options: [],
    };
  }
}

async function listOrganizations(auth: TogglAuthValue): Promise<DropdownOption<number>[]> {
  if (togglApi.isTwo(auth)) {
    const organizationId = togglApi.twoOrganizationId(auth);
    return [{ label: `Organization ${organizationId}`, value: organizationId }];
  }
  const organizations = await togglApi.request<Named[]>({
    auth,
    method: togglApi.HttpMethod.GET,
    path: '/me/organizations',
  });
  return (organizations ?? []).map((org) => ({ label: org.name, value: org.id }));
}

async function listWorkspaces(auth: TogglAuthValue): Promise<DropdownOption<number>[]> {
  if (togglApi.isTwo(auth)) {
    const workspaces = await togglApi.twoWorkspaces(auth);
    return workspaces.map((workspace) => ({
      label: workspace.name,
      value: workspace.id,
    }));
  }
  const workspaces = await togglApi.request<Named[]>({
    auth,
    method: togglApi.HttpMethod.GET,
    path: '/me/workspaces',
  });
  return (workspaces ?? []).map((workspace) => ({
    label: workspace.name,
    value: workspace.id,
  }));
}

async function listClients({
  auth,
  workspaceId,
}: {
  auth: TogglAuthValue;
  workspaceId: number;
}): Promise<DropdownOption<number>[]> {
  if (togglApi.isTwo(auth)) {
    const clients = await togglApi.listTwoPages<TwoClient>({
      auth,
      path: `/workspaces/${workspaceId}/clients`,
    });
    return clients.map((client) => ({ label: client.name, value: client.id }));
  }
  const clients = await togglApi.request<Named[] | null>({
    auth,
    method: togglApi.HttpMethod.GET,
    path: `/workspaces/${workspaceId}/clients`,
  });
  return (clients ?? []).map((client) => ({
    label: client.name,
    value: client.id,
  }));
}

async function listProjects({
  auth,
  workspaceId,
}: {
  auth: TogglAuthValue;
  workspaceId: number;
}): Promise<DropdownOption<number>[]> {
  if (togglApi.isTwo(auth)) {
    const projects = await togglApi.listTwoPages<TwoProject>({
      auth,
      path: togglApi.twoWorkspacePath({
        auth,
        workspaceId,
        path: '/projects',
      }),
      queryParams: { archived: 'false' },
    });
    return projects.map((project) => ({
      label: project.name,
      value: project.id,
    }));
  }
  const projects = await togglApi.request<Named[] | null>({
    auth,
    method: togglApi.HttpMethod.GET,
    path: `/workspaces/${workspaceId}/projects`,
  });
  return (projects ?? []).map((project) => ({
    label: project.name,
    value: project.id,
  }));
}

async function listTags({
  auth,
  workspaceId,
}: {
  auth: TogglAuthValue;
  workspaceId: number;
}): Promise<DropdownOption<string>[]> {
  if (togglApi.isTwo(auth)) {
    const tags = await togglApi.listTwoPages<TwoTag>({
      auth,
      path: `/workspaces/${workspaceId}/tags`,
    });
    return tags.map((tag) => ({ label: tag.name, value: tag.name }));
  }
  const tags = await togglApi.request<Named[] | null>({
    auth,
    method: togglApi.HttpMethod.GET,
    path: `/workspaces/${workspaceId}/tags`,
  });
  return (tags ?? []).map((tag) => ({ label: tag.name, value: tag.name }));
}

async function listTasks({
  auth,
  workspaceId,
  projectId,
}: {
  auth: TogglAuthValue;
  workspaceId: number;
  projectId: number;
}): Promise<DropdownOption<number>[]> {
  if (togglApi.isTwo(auth)) {
    const tasks = await togglApi.listTwoPages<TwoTask>({
      auth,
      path: togglApi.twoWorkspacePath({ auth, workspaceId, path: '/tasks' }),
      queryParams: { project_id: String(projectId), archived: 'false' },
    });
    return tasks.map((task) => ({ label: task.name, value: task.id }));
  }
  const response = await togglApi.request<{ data: Named[] | null }>({
    auth,
    method: togglApi.HttpMethod.GET,
    path: `/workspaces/${workspaceId}/tasks`,
    queryParams: { pid: String(projectId) },
  });
  return (response?.data ?? []).map((task) => ({
    label: task.name,
    value: task.id,
  }));
}

function clientDropdown({
  required,
  description,
}: {
  required: boolean;
  description: string;
}) {
  return Property.Dropdown({
    auth: togglTrackAuth,
    displayName: 'Client',
    description,
    required,
    refreshers: ['workspace_id'],
    options: async ({ auth, workspace_id }) =>
      loadOptions({
        auth,
        missing: workspace_id ? null : 'Select a workspace first',
        errorLabel: 'clients',
        load: (connection) =>
          listClients({
            auth: connection,
            workspaceId: togglApi.requireId({
              value: workspace_id,
              label: 'Workspace',
            }),
          }),
      }),
  });
}

async function listTagIds({
  auth,
  workspaceId,
}: {
  auth: TogglAuthValue;
  workspaceId: number;
}): Promise<DropdownOption<number>[]> {
  if (togglApi.isTwo(auth)) {
    const tags = await togglApi.listTwoPages<TwoTag>({
      auth,
      path: `/workspaces/${workspaceId}/tags`,
    });
    return tags.map((tag) => ({ label: tag.name, value: tag.id }));
  }
  const tags = await togglApi.request<Named[] | null>({
    auth,
    method: togglApi.HttpMethod.GET,
    path: `/workspaces/${workspaceId}/tags`,
  });
  return (tags ?? []).map((tag) => ({ label: tag.name, value: tag.id }));
}

function workspaceDropdown({ required }: { required: boolean }) {
  return Property.Dropdown({
    auth: togglTrackAuth,
    displayName: 'Workspace',
    description: required
      ? 'Pick a workspace, or map a workspace ID.'
      : 'Empty: all workspaces on Classic, your current workspace on 2.0.',
    required,
    refreshers: [],
    options: async ({ auth }) =>
      loadOptions({
        auth,
        missing: null,
        errorLabel: 'workspaces',
        load: listWorkspaces,
      }),
  });
}

function projectDropdown({
  required,
  description,
}: {
  required: boolean;
  description: string;
}) {
  return Property.Dropdown({
    auth: togglTrackAuth,
    displayName: 'Project',
    description,
    required,
    refreshers: ['workspace_id'],
    options: async ({ auth, workspace_id }) =>
      loadOptions({
        auth,
        missing: workspace_id ? null : 'Select a workspace first',
        errorLabel: 'projects',
        load: (connection) =>
          listProjects({
            auth: connection,
            workspaceId: togglApi.requireId({
              value: workspace_id,
              label: 'Workspace',
            }),
          }),
      }),
  });
}

function updateFlag({
  displayName,
  description,
}: {
  displayName: string;
  description: string;
}) {
  return Property.StaticDropdown({
    displayName,
    description,
    required: false,
    options: {
      disabled: false,
      options: [
        { label: 'Yes', value: 'yes' },
        { label: 'No', value: 'no' },
      ],
    },
  });
}

function flagValue(value: string | undefined | null): boolean | undefined {
  if (value === 'yes') return true;
  if (value === 'no') return false;
  return undefined;
}

function tagListValue({
  tags,
  clearTags,
}: {
  tags: string[] | undefined;
  clearTags: boolean | undefined;
}): string[] | undefined {
  if (clearTags) {
    if (tags && tags.length > 0) {
      throw new Error('Set Tags or Clear Tags, not both.');
    }
    return [];
  }
  return tags && tags.length > 0 ? tags : undefined;
}

export const togglCommon = {
  updateFlag,
  flagValue,
  tagListValue,
  organization_id: Property.Dropdown({
    auth: togglTrackAuth,
    displayName: 'Organization',
    description: 'On Toggl 2.0, the organization from your connection is used.',
    required: true,
    refreshers: [],
    options: async ({ auth }) =>
      loadOptions({
        auth,
        missing: null,
        errorLabel: 'organizations',
        load: listOrganizations,
      }),
  }),
  workspace_id: workspaceDropdown({ required: true }),
  optional_workspace_id: workspaceDropdown({ required: false }),
  client_id: clientDropdown({
    required: false,
    description: 'The client to associate the project with.',
  }),
  required_client_id: clientDropdown({
    required: true,
    description: 'Pick a client, or map a client ID.',
  }),
  tag_id: Property.Dropdown({
    auth: togglTrackAuth,
    displayName: 'Tag',
    description: 'Pick a tag, or map a tag ID.',
    required: true,
    refreshers: ['workspace_id'],
    options: async ({ auth, workspace_id }) =>
      loadOptions({
        auth,
        missing: workspace_id ? null : 'Select a workspace first',
        errorLabel: 'tags',
        load: (connection) =>
          listTagIds({
            auth: connection,
            workspaceId: togglApi.requireId({
              value: workspace_id,
              label: 'Workspace',
            }),
          }),
      }),
  }),
  project_id: projectDropdown({
    required: true,
    description: 'Pick a project, or map a project ID.',
  }),
  optional_project_id: projectDropdown({
    required: false,
    description: 'The project this time entry belongs to.',
  }),
  tags: Property.MultiSelectDropdown({
    auth: togglTrackAuth,
    displayName: 'Tags',
    description: 'Tags for the time entry. Missing tags are created.',
    required: false,
    refreshers: ['workspace_id'],
    options: async ({ auth, workspace_id }) =>
      loadOptions({
        auth,
        missing: workspace_id ? null : 'Select a workspace first',
        errorLabel: 'tags',
        load: (connection) =>
          listTags({
            auth: connection,
            workspaceId: togglApi.requireId({
              value: workspace_id,
              label: 'Workspace',
            }),
          }),
      }),
  }),
  optional_task_id: taskDropdown({
    projectField: 'project_id',
    description: 'The task this time entry belongs to.',
  }),
  projectDropdown,
  taskDropdown,
};

function taskDropdown({
  projectField,
  description,
}: {
  projectField: string;
  description: string;
}) {
  return Property.Dropdown({
    auth: togglTrackAuth,
    displayName: 'Task',
    description,
    required: false,
    refreshers: ['workspace_id', projectField],
    options: async (context) => {
      const auth = context.auth;
      const workspaceValue = context['workspace_id'];
      const projectValue = context[projectField];
      return loadOptions({
        auth,
        missing:
          workspaceValue && projectValue
            ? null
            : 'Select a workspace and project first',
        errorLabel: 'tasks',
        load: (connection) =>
          listTasks({
            auth: connection,
            workspaceId: togglApi.requireId({
              value: workspaceValue,
              label: 'Workspace',
            }),
            projectId: togglApi.requireId({
              value: projectValue,
              label: 'Project',
            }),
          }),
      });
    },
  });
}

type Named = { id: number; name: string };

type DropdownOption<T> = { label: string; value: T };

type DropdownState<T> = {
  disabled: boolean;
  placeholder?: string;
  options: DropdownOption<T>[];
};
