import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { motionAuth } from '../auth';
import {
  BASE_URL,
  priority,
  projectId,
  statusId,
  taskId,
  userId,
  workspaceId,
} from '../common/props';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const updateTask = createAction({
  auth: motionAuth,
  name: 'update-task',
  classification: 'WRITE',
  displayName: 'Update Task',
  description: 'Updates an existing task in Motion.',
  audience: 'both',
  aiMetadata: { description: 'Updates fields on an existing Motion task identified by task ID — name, description, due date, duration, status, priority, project, assignee, and labels. Use when an agent needs to modify a known task rather than create one. Requires the task ID; only the provided fields are sent. Idempotent: re-applying the same values leaves the task in the same state.', idempotent: true },
  props: {
    workspaceId: workspaceId('Workspace'),
    taskId: taskId,
    emptyFieldsNote: Property.MarkDown({
      value: 'Only the fields you fill in are sent to Motion.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      displayName: 'Task Name',
      required: false,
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
      key: 'target',
      display: 'section',
      label: 'Task to Update',
      icon: 'inbox',
      props: ['workspaceId', 'taskId'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: [
        'emptyFieldsNote',
        'name',
        'description',
        'dueDate',
        'duration',
        'statusId',
        'priority',
        'projectId',
        'assigneeId',
        'labels',
      ],
    },
  ],
  async run({ auth, propsValue }) {
    const {
      name,
      workspaceId,
      description,
      dueDate,
      duration,
      statusId,
      priority,
      projectId,
      assigneeId,
    } = propsValue;
    const labels = propsValue.labels ?? [];
    const response = await httpClient.sendRequest({
      method: HttpMethod.PATCH,
      url: `${BASE_URL}/tasks/${propsValue.taskId}`,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': auth.secret_text,
      },
      body: {
        name,
        workspaceId,
        description,
        priority,
        dueDate,
        duration,
        status: statusId,
        projectId,
        assigneeId,
        labels: labels.length > 0 ? labels : undefined,
      },
    });

    return response.body;
  },
});
