import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { podioClient } from '../common/client';
import { podioProps } from '../common/props';
import { podioUtils } from '../common/utils';
import { podioAuth } from '../auth';
import { createTaskOutputSchema } from '../output-schemas';

export const updateTaskAction = createAction({
  auth: podioAuth,
  name: 'update_task',
  outputSchema: createTaskOutputSchema,
  classification: 'WRITE',
  displayName: 'Update Task',
  description: 'Modify an existing task\'s details or status. Only specified fields will be updated.',
  audience: 'human',
  aiMetadata: { description: 'Updates an existing Podio task identified by task id; only the fields you supply change, and this includes toggling its completed flag, reassigning it, or editing text, due date, labels, and reminders. Use to edit or complete a known task; requires the task id and at least one field to change. Idempotent — repeating with the same values yields the same task state.', idempotent: true },
  propertyGroups: [
    { key: 'target', display: 'section', label: 'Task to update', icon: 'file', props: ['taskId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'text', props: ['changesNote', 'text', 'description', 'dueDate', 'dueTime', 'responsible', 'completed', 'private'] },
    { key: 'extras', display: 'section', label: 'Labels and files', icon: 'tag', props: ['labels', 'fileIds'] },
    { key: 'destination', display: 'section', label: 'Destination', icon: 'inbox', props: ['orgId', 'spaceId', 'refType', 'appId', 'refId'] },
  ],
  props: {
    taskId: podioProps.taskId({ required: true }),

    changesNote: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    text: Property.LongText({
      displayName: 'Task Text',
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
      placeholder: '2026-12-31',
    }),
    dueTime: Property.ShortText({
      displayName: 'Due Time',
      description: 'In your Podio time zone.',
      required: false,
      width: 'half',
      placeholder: '14:30:00',
    }),
    responsible: Property.Number({
      displayName: 'Responsible User ID',
      description: 'The new owner\'s Podio user ID.',
      required: false,
    }),
    completed: Property.Checkbox({
      displayName: 'Completed',
      description: 'Turn on to complete the task. Off changes nothing.',
      required: false,
    }),
    private: Property.Checkbox({
      displayName: 'Private',
      description: 'Turn on to make the task private. Off changes nothing.',
      required: false,
    }),

    labels: Property.Array({
      displayName: 'Labels',
      description: 'Label names.',
      required: false,
    }),
    fileIds: Property.Array({
      displayName: 'Attach Files',
      description: 'IDs of files already uploaded to Podio.',
      required: false,
    }),

    orgId: podioProps.orgId({ required: false }),
    spaceId: podioProps.spaceId({ required: false, description: 'Narrows the lists below.' }),
    refType: podioProps.refType({ required: false }),
    appId: podioProps.appId({ required: false, description: 'Only needed to list items to pick from.' }),
    refId: podioProps.refId({ required: false }),

    reminder: Property.Object({
      displayName: 'Reminder',
      description: 'Key: remind_delta, in minutes before due. Empty value removes it.',
      required: false,
      advanced: true,
    }),
    hook: podioProps.hook({ required: false, advanced: true }),
    silent: podioProps.silent({ required: false, advanced: true }),
  },
  async run(context) {
    const { 
      taskId,
      text, 
      description, 
      dueDate, 
      dueTime, 
      private: isPrivate,
      completed,
      refType,
      refId, 
      responsible, 
      labels, 
      fileIds, 
      reminder, 
      hook, 
      silent 
    } = context.propsValue;

    if (!taskId) {
      throw new Error('Task ID is required to update a task. Please provide a valid task ID.');
    }

    if (refType && !refId) {
      throw new Error('Object is required when Attach To is set. Please select an object from the dropdown.');
    }

    if (!refType && refId) {
      throw new Error('Attach To is required when Object is set. Please choose what to attach to first.');
    }

    if (fileIds && !Array.isArray(fileIds)) {
      throw new Error('Attach Files must be provided as an array of numbers.');
    }

    if (labels && !Array.isArray(labels)) {
      throw new Error('Labels must be provided as an array of strings or numbers.');
    }

    const body: UpdateTaskBody = {};
    let updateCount = 0;

    if (text !== undefined) {
      if (typeof text !== 'string') {
        throw new Error('Text must be a string.');
      }
      body.text = text;
      updateCount++;
    }

    if (description !== undefined) {
      if (typeof description !== 'string') {
        throw new Error('Description must be a string.');
      }
      body.description = description;
      updateCount++;
    }

    if (dueDate !== undefined) {
      body.due_date = podioUtils.dueDate({ value: dueDate });
      updateCount++;
    }

    if (dueTime !== undefined) {
      body.due_time = dueTime;
      updateCount++;
    }

    if (isPrivate === true) {
      body.private = true;
      updateCount++;
    }

    if (completed === true) {
      body.completed = true;
      updateCount++;
    }

    if (refType) {
      body.ref_type = refType;
      updateCount++;
    }

    if (refId) {
      body.ref_id = refId;
      updateCount++;
    }

    if (responsible !== undefined) {
      if (typeof responsible !== 'number') {
        throw new Error('Responsible user ID must be a number.');
      }
      body.responsible = responsible;
      updateCount++;
    }

    if (labels && Array.isArray(labels) && labels.length > 0) {
      body.labels = labels.filter((label: unknown) => 
        (typeof label === 'string' && label.trim().length > 0) || 
        typeof label === 'number'
      );
      updateCount++;
    }

    if (fileIds && Array.isArray(fileIds) && fileIds.length > 0) {
      body.file_ids = fileIds.filter((id: unknown) => 
        typeof id === 'number' || (typeof id === 'string' && !isNaN(Number(id)))
      );
      updateCount++;
    }

    if (reminder && typeof reminder === 'object') {
      if (reminder['remind_delta'] === null || reminder['remind_delta'] === '') {
        body.reminder = { remind_delta: null };
        updateCount++;
      } else {
        const parsedReminder = podioUtils.reminder({ value: reminder });
        if (parsedReminder) {
          body.reminder = parsedReminder;
          updateCount++;
        } else if (String(reminder['remind_delta'] ?? '').trim() !== '') {
          throw new Error('Reminder remind_delta must be a number of minutes before the due date.');
        }
      }
    }

    if (updateCount === 0) {
      throw new Error('At least one field must be provided to update the task. Please specify which fields you want to modify.');
    }

    const queryParams: QueryParams = {};
    if (typeof hook === 'boolean') {
      queryParams['hook'] = hook.toString();
    }
    if (typeof silent === 'boolean') {
      queryParams['silent'] = silent.toString();
    }

    return await podioClient.request<{
      task_id: number;
      }>({
      method: HttpMethod.PUT,
      auth: context.auth,
      path: `/task/${taskId}`,
      body,
      query: queryParams,
    });
  },
});

type UpdateTaskBody = {
  text?: string;
  description?: string;
  due_date?: string;
  due_time?: string;
  private?: boolean;
  completed?: boolean;
  ref_type?: string;
  ref_id?: unknown;
  responsible?: number;
  labels?: unknown[];
  file_ids?: unknown[];
  reminder?: Record<string, unknown>;
};
