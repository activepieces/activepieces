import { Property, createAction } from '@activepieces/pieces-framework';
import { workelAuth } from '../auth';
import { WorkelItem, WorkelTask, workelClient } from '../common/client';
import { workelProps } from '../common/props';
import { workelValidation } from '../common/validation';

export const createTask = createAction({
  auth: workelAuth,
  name: 'create_task',
  displayName: 'Create Task',
  description: 'Creates a new task in a Workel project.',
  classification: 'WRITE',
  aiMetadata: {
    description:
      "Creates a new Workel task in the given project. If a column is chosen the task is placed in that board column; otherwise Workel puts it in the project's first open column. Not idempotent across separate runs: each run creates a new task.",
    idempotent: false,
  },
  props: {
    project_id: workelProps.project({ required: true }),
    column_id: workelProps.column({
      required: false,
      description: "Optional. Leave empty to place the task in the project's first open column.",
    }),
    title: Property.ShortText({
      displayName: 'Title',
      required: true,
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    priority: workelProps.priority(),
    due_date: Property.ShortText({
      displayName: 'Due Date',
      description: 'Format: YYYY-MM-DD (e.g. 2026-12-31).',
      required: false,
    }),
    due_time: Property.ShortText({
      displayName: 'Due Time',
      description: '24-hour format HH:mm (e.g. 17:30). Requires a due date.',
      required: false,
    }),
    progress: Property.Number({
      displayName: 'Progress (%)',
      description: 'Whole number from 0 to 100.',
      required: false,
    }),
    assignee_ids: workelProps.members({
      displayName: 'Assignees',
      description: 'Workspace members to assign to the task.',
    }),
  },
  async run({ auth, propsValue }) {
    const dueDate = workelValidation.normalizeDate({ value: propsValue.due_date, field: 'Due Date' });
    const dueTime = workelValidation.normalizeTime({ value: propsValue.due_time, field: 'Due Time' });
    if (dueTime && !dueDate) {
      throw new Error('Due Time needs a Due Date. Workel ignores a time without a date.');
    }

    const placement = workelValidation.isBlank(propsValue.column_id)
      ? { project_id: propsValue.project_id }
      : { card_id: propsValue.column_id };

    const body: Record<string, unknown> = {
      title_text: propsValue.title,
      ...placement,
      ...(workelValidation.isBlank(propsValue.description) ? {} : { description: propsValue.description }),
      ...(workelValidation.isBlank(propsValue.priority) ? {} : { priority: propsValue.priority }),
      ...(isNumber(propsValue.progress) ? { progress: Math.round(propsValue.progress) } : {}),
      ...(dueDate ? { end_date: dueDate } : {}),
      ...(dueTime ? { end_time: dueTime } : {}),
      ...(propsValue.assignee_ids && propsValue.assignee_ids.length > 0 ? { user_ids: propsValue.assignee_ids } : {}),
    };

    const response = await workelClient.post<WorkelItem<WorkelTask>>({
      apiKey: auth.secret_text,
      path: '/tasks',
      body,
    });
    return workelClient.flattenTask(response.data);
  },
});

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
