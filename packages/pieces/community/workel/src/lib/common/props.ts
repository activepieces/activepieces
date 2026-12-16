import { Property } from '@activepieces/pieces-framework';
import { workelAuth } from '../auth';
import { WorkelColumn, WorkelMember, WorkelProject, workelClient } from './client';

export const workelProps = {
  project: ({ required, description = 'The Workel project.' }: { required: boolean; description?: string }) =>
    Property.Dropdown({
      auth: workelAuth,
      displayName: 'Project',
      description,
      required,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) return NOT_CONNECTED;
        const projects = await workelClient.paginate<WorkelProject>({
          apiKey: auth.secret_text,
          path: '/projects',
          maxItems: 1000,
        });
        return {
          disabled: false,
          placeholder: projects.length === 0 ? 'No projects found' : 'Select a project',
          options: projects.map((project) => ({ label: project.name, value: project.id })),
        };
      },
    }),

  column: ({
    required,
    description = 'The board column (e.g. "To Do", "Done").',
  }: {
    required: boolean;
    description?: string;
  }) =>
    Property.Dropdown({
      auth: workelAuth,
      displayName: 'Column',
      description,
      required,
      refreshers: ['project_id'],
      options: async ({ auth, project_id }) => {
        if (!auth) return NOT_CONNECTED;
        if (!project_id) {
          return { disabled: true, placeholder: 'Select a project first', options: [] };
        }
        const columns = await workelClient.paginate<WorkelColumn>({
          apiKey: auth.secret_text,
          path: `/projects/${encodeURIComponent(String(project_id))}/cards`,
          maxItems: 500,
        });
        return {
          disabled: false,
          placeholder: 'Select a column',
          options: [...columns]
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
            .map((column) => ({
              label: column.is_done ? `${column.name} (done)` : column.name,
              value: column.id,
            })),
        };
      },
    }),

  members: ({ displayName, description }: { displayName: string; description: string }) =>
    Property.MultiSelectDropdown({
      auth: workelAuth,
      displayName,
      description,
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) return NOT_CONNECTED;
        const members = await workelClient.paginate<WorkelMember>({
          apiKey: auth.secret_text,
          path: '/members',
          maxItems: 1000,
        });
        return {
          disabled: false,
          options: members.map((member) => ({
            label: `${member.name} (${member.email})`,
            value: member.id,
          })),
        };
      },
    }),

  taskId: () =>
    Property.ShortText({
      displayName: 'Task ID',
      description: 'The ID of the task (e.g. from a trigger or the Find Tasks action).',
      required: true,
    }),

  priority: () =>
    Property.StaticDropdown({
      displayName: 'Priority',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Urgent', value: 'urgent' },
          { label: 'High', value: 'high' },
          { label: 'Medium', value: 'medium' },
          { label: 'Low', value: 'low' },
          { label: 'None', value: 'none' },
        ],
      },
    }),
};

const NOT_CONNECTED = {
  disabled: true,
  placeholder: 'Connect your Workel account first',
  options: [],
};
