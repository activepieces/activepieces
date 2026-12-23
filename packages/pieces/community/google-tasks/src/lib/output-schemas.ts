import { OutputSchema, OutputSchemaField } from '@activepieces/pieces-framework';

const taskFields: OutputSchemaField[] = [
  { key: 'title', label: 'Title' },
  { key: 'status', label: 'Status' },
  { key: 'id', label: 'Task ID' },
  { key: 'notes', label: 'Notes' },
  { key: 'due', label: 'Due Date', format: 'date' },
  { key: 'completed', label: 'Completed At', format: 'datetime' },
  { key: 'updated', label: 'Updated At', format: 'datetime' },
  { key: 'parent', label: 'Parent Task ID' },
  { key: 'position', label: 'Position' },
  { key: 'webViewLink', label: 'Task Link', format: 'url', description: 'Link to the task in the Google Tasks web app. Set by Google; may be absent.' },
  { key: 'selfLink', label: 'API Link', format: 'url', description: 'Google Tasks API URL of this task.' },
  { key: 'etag', label: 'ETag', description: 'Version tag of the task; changes on every edit.' },
  { key: 'kind', label: 'Kind', description: 'Always "tasks#task".' },
  {
    key: 'links',
    label: 'Links',
    description: 'Read-only links Google attached to the task, such as the email or chat message it came from. Empty or absent when there are none.',
    listItems: [
      { key: 'type', label: 'Link Type', description: 'For example email, generic, chat_message or keep_note.' },
      { key: 'description', label: 'Link Description', description: 'May be empty.' },
      { key: 'link', label: 'Link URL', format: 'url' },
    ],
  },
  { key: 'hidden', label: 'Hidden', format: 'boolean', description: 'True for a hidden task: completed and then cleared, or completed in the Google Tasks apps. May be absent.' },
  {
    key: 'assignmentInfo',
    label: 'Assignment',
    description: 'Set only for a task assigned to you from Google Docs or a Chat space.',
    children: [
      { key: 'linkToTask', label: 'Original Task Link', format: 'url' },
      { key: 'surfaceType', label: 'Assigned From', description: 'DOCUMENT or SPACE. The whole assignment is absent on tasks not assigned from Docs or Chat.' },
      {
        key: 'driveResourceInfo',
        label: 'Document',
        children: [
          { key: 'driveFileId', label: 'Drive File ID' },
          { key: 'resourceKey', label: 'Resource Key' },
        ],
      },
      {
        key: 'spaceInfo',
        label: 'Chat Space',
        children: [{ key: 'space', label: 'Space', description: 'In the form spaces/{space}.' }],
      },
    ],
  },
];

const newTaskFields = taskFields.filter((field) => field.key !== 'hidden' && field.key !== 'assignmentInfo');

const taskListFields: OutputSchemaField[] = [
  { key: 'title', label: 'Title' },
  { key: 'id', label: 'Task List ID' },
  { key: 'updated', label: 'Updated At', format: 'datetime' },
  { key: 'selfLink', label: 'API Link', format: 'url', description: 'Google Tasks API URL of this task list.' },
  { key: 'etag', label: 'ETag', description: 'Version tag of the task list.' },
  { key: 'kind', label: 'Kind', description: 'Always "tasks#taskList".' },
];

export const googleTasksGetTaskOutputSchema: OutputSchema = {
  fields: taskFields,
};

export const googleTasksCompleteTaskOutputSchema: OutputSchema = {
  fields: taskFields,
};

export const googleTasksCreateTaskOutputSchema: OutputSchema = {
  fields: newTaskFields,
};

export const googleTasksMoveTaskOutputSchema: OutputSchema = {
  fields: taskFields,
};

export const googleTasksUpdateTaskOutputSchema: OutputSchema = {
  fields: taskFields,
};

export const googleTasksAddTaskOutputSchema: OutputSchema = {
  fields: [
    { key: 'status', label: 'Status Code', format: 'number' },
    { key: 'headers', label: 'Headers', dynamicKey: true },
    { key: 'body', label: 'Task', value: 'body', children: newTaskFields },
  ],
};

export const googleTasksFindTasksOutputSchema: OutputSchema = {
  fields: [
    { key: 'tasks', label: 'Tasks', listItems: taskFields, labelKey: 'title' },
    { key: 'count', label: 'Count', format: 'number' },
    { key: 'truncated', label: 'More Tasks Available', format: 'boolean' },
    { key: 'next_page_token', label: 'Next Page Token', description: 'Pass as Page Token to get the next page. "#END" on the last page.' },
  ],
};

export const googleTasksListTaskListsOutputSchema: OutputSchema = {
  fields: [
    { key: 'taskLists', label: 'Task Lists', listItems: taskListFields, labelKey: 'title' },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const googleTasksClearCompletedTasksOutputSchema: OutputSchema = {
  fields: [{ key: 'cleared', label: 'Cleared', format: 'boolean' }],
};

export const googleTasksDeleteTaskOutputSchema: OutputSchema = {
  fields: [
    { key: 'deleted', label: 'Deleted', format: 'boolean' },
    { key: 'alreadyAbsent', label: 'Already Absent', format: 'boolean' },
  ],
};

export const googleTasksNewTaskTriggerOutputSchema: OutputSchema = {
  fields: taskFields,
};
