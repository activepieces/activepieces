import { createAction, Property } from '@activepieces/pieces-framework';
import { motionAuth } from '../auth';
import {
  BASE_URL,
  priority,
  projectId,
  statusId,
  userId,
  workspaceId,
} from '../common/props';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';


export const createTask = createAction({
  auth: motionAuth,
  name: 'create-task',
  classification: 'WRITE',
  displayName: 'Create Task',
  description: 'Creates a new task.',
  audience: 'both',
  aiMetadata: { description: 'Creates a new task in a Motion workspace, with optional due date, duration, status, priority, project, assignee, and labels. Use when an agent needs to add a to-do or scheduled item to Motion. Requires the target workspace ID and a task name. Not idempotent: each call creates a separate task.', idempotent: false },
  props: {
    workspaceId: workspaceId('Workspace'),
    name: Property.ShortText({
      displayName: 'Task Name',
      placeholder: 'Prepare quarterly report',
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
    duration: Property.Number({
      displayName: 'Duration',
      description: 'Minutes the task should take.',
      required: false,
      width: 'half',
    }),
    statusId: { ...statusId, width: 'half' },
    priority: { ...priority, width: 'half' },
    projectId: { ...projectId, width: 'half' },
    assigneeId: { ...userId, width: 'half' },
    labels: Property.Array({
      displayName: 'Labels',
      description: 'Names of the labels to add to the task.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'task',
      display: 'section',
      label: 'Task',
      icon: 'text',
      props: ['workspaceId', 'name', 'description'],
    },
    {
      key: 'schedule',
      display: 'section',
      label: 'Schedule',
      icon: 'calendar',
      props: ['dueDate', 'duration'],
    },
    {
      key: 'details',
      display: 'section',
      label: 'Details',
      icon: 'sliders',
      props: ['statusId', 'priority', 'projectId', 'assigneeId', 'labels'],
    },
  ],
  async run({ auth, propsValue }) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${BASE_URL}/tasks`,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': auth.secret_text,
      },
      body: {
        name: propsValue.name,
        workspaceId: propsValue.workspaceId,
        description: propsValue.description,
        dueDate: propsValue.dueDate,
        duration: propsValue.duration,
        status: propsValue.statusId,
        priority: propsValue.priority,
        projectId: propsValue.projectId,
        assigneeId: propsValue.assigneeId,
        labels: (propsValue.labels as string[]) || [],
      },
    });

    return response.body;
  },
});
