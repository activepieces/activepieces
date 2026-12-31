import { createAction, Property } from '@activepieces/pieces-framework';
import { motionAuth } from '../auth';
import { BASE_URL, priority, workspaceId } from '../common/props';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const createProject = createAction({
  auth: motionAuth,
  name: 'create-project',
  classification: 'WRITE',
  displayName: 'Create Project',
  description: 'Creates a project in a Motion workspace.',
  audience: 'both',
  aiMetadata: { description: 'Creates a new project in a Motion workspace, with optional description, due date, priority, and labels. Use when an agent needs a container to organize tasks under. Requires the target workspace ID and a project name. Not idempotent: each call creates a separate project.', idempotent: false },
  props: {
    workspaceId: workspaceId('Workspace'),
    name: Property.ShortText({
      displayName: 'Project Name',
      placeholder: 'Website redesign',
      required: true,
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    dueDate: Property.DateTime({
      displayName: 'Due Date',
      required: false,
      width: 'half',
    }),
    priority: { ...priority, width: 'half' },
    labels: Property.Array({
      displayName: 'Labels',
      description: 'Names of the labels to add to the project.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'project',
      display: 'section',
      label: 'Project',
      icon: 'text',
      props: ['workspaceId', 'name', 'description'],
    },
    {
      key: 'details',
      display: 'section',
      label: 'Details',
      icon: 'sliders',
      props: ['dueDate', 'priority', 'labels'],
    },
  ],
  async run({ auth, propsValue }) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${BASE_URL}/projects`,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': auth.secret_text,
      },
      body: {
        name: propsValue.name,
        workspaceId: propsValue.workspaceId,
        description: propsValue.description,
        dueDate: propsValue.dueDate,
        priority: propsValue.priority,
        labels: (propsValue.labels as string[]) || [],
      },
    });

    return response.body;
  },
});
