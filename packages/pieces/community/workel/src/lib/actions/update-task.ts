import { Property, createAction } from '@activepieces/pieces-framework';
import { workelAuth } from '../auth';
import { WorkelItem, WorkelTask, workelClient } from '../common/client';
import { workelProps } from '../common/props';
import { workelValidation } from '../common/validation';

export const updateTask = createAction({
  auth: workelAuth,
  name: 'update_task',
  displayName: 'Update Task',
  description: 'Updates an existing task. Only the fields you fill in are changed.',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Updates fields on an existing Workel task by ID: title, description, priority, progress, due date/time, board column (to move it, including to a column in another project, or to a "done" column to complete it) and assignees. Empty fields are left unchanged. Assignees, when given, REPLACE the current set. Idempotent: repeating the same update leaves the task in the same state.',
    idempotent: true,
  },
  props: {
    task_id: workelProps.taskId(),
    title: Property.ShortText({ displayName: 'Title', required: false }),
    description: Property.LongText({ displayName: 'Description', required: false }),
    priority: workelProps.priority(),
    due_date: Property.ShortText({
      displayName: 'Due Date',
      description: 'Format: YYYY-MM-DD.',
      required: false,
    }),
    due_time: Property.ShortText({
      displayName: 'Due Time',
      description: '24-hour format HH:mm.',
      required: false,
    }),
    progress: Property.Number({
      displayName: 'Progress (%)',
      description: 'Whole number from 0 to 100.',
      required: false,
    }),
    project_id: workelProps.project({
      required: false,
      description: 'Only needed to pick a column below. Choose the project you want to move the task into.',
    }),
    column_id: workelProps.column({
      required: false,
      description: 'Move the task to this column. Pick a "done" column to mark the task complete.',
    }),
    assignee_ids: workelProps.members({
      displayName: 'Assignees',
      description: 'Replaces the current assignees. Leave empty to keep them unchanged.',
    }),
  },
  async run({ auth, propsValue }) {
    const dueDate = workelValidation.normalizeDate({ value: propsValue.due_date, field: 'Due Date' });
    const dueTime = workelValidation.normalizeTime({ value: propsValue.due_time, field: 'Due Time' });
    const { isBlank } = workelValidation;

    const body: Record<string, unknown> = {
      ...(isBlank(propsValue.title) ? {} : { title_text: propsValue.title }),
      ...(isBlank(propsValue.description) ? {} : { description: propsValue.description }),
      ...(isBlank(propsValue.priority) ? {} : { priority: propsValue.priority }),
      ...(typeof propsValue.progress === 'number' ? { progress: Math.round(propsValue.progress) } : {}),
      ...(dueDate ? { end_date: dueDate } : {}),
      ...(dueTime ? { end_time: dueTime } : {}),
      ...(isBlank(propsValue.column_id) ? {} : { card_id: propsValue.column_id }),
      ...(propsValue.assignee_ids && propsValue.assignee_ids.length > 0 ? { user_ids: propsValue.assignee_ids } : {}),
    };

    if (Object.keys(body).length === 0) {
      throw new Error('Nothing to update. Fill in at least one field to change.');
    }

    const response = await workelClient.patch<WorkelItem<WorkelTask>>({
      apiKey: auth.secret_text,
      path: `/tasks/${encodeURIComponent(propsValue.task_id)}`,
      body,
    });
    return workelClient.flattenTask(response.data);
  },
});
