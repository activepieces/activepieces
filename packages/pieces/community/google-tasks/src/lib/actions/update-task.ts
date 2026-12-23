import { createAction, Property } from '@activepieces/pieces-framework';
import {
  HttpMethod,
  AuthenticationType,
  httpClient,
} from '@activepieces/pieces-common';
import { googleTasksCommon, Task, TaskStatus } from '../common';
import { googleTasksAuth } from '../auth';
import { googleTasksUpdateTaskOutputSchema } from '../output-schemas';

export const googleTasksUpdateTaskAction = createAction({
  auth: googleTasksAuth,
  name: 'update_task',
  classification: 'WRITE',
  displayName: 'Update Task',
  description:
    'Edit an existing task — title, notes, due date, or status — or clear its notes or due date.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Edit an existing task\'s title, notes, due date, or status (e.g. rename, change due date, reopen). Partial update — only provided fields change; empty fields are left as they are. To remove the notes or the due date set clear_notes / clear_due to true (do not also pass a new value for that field). Pass status exactly as needsAction or completed: a direct call refuses any other value, and in a flow a value that matches neither (ignoring case, spaces, dashes and underscores) is skipped while the other fields are still updated. Not idempotent (use Mark Task Complete for the common complete case).',
    idempotent: false,
  },
  outputSchema: googleTasksUpdateTaskOutputSchema,
  props: {
    tasks_list: googleTasksCommon.tasksList,
    task_id: Property.ShortText({
      displayName: 'Task ID',
      description:
        'The ID of the task to update. Obtain the id from Find Tasks.',
      required: true,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      description: 'New title for the task.',
      required: false,
    }),
    notes: Property.LongText({
      displayName: 'Notes',
      description: 'New notes / description for the task.',
      required: false,
    }),
    due: Property.DateTime({
      displayName: 'Due Date',
      description:
        'New due date for the task. Google Tasks keeps only the date, taken in UTC; the time is ignored. Enter a plain date like 2026-10-15 so the day does not shift.',
      required: false,
    }),
    clear_notes: Property.Checkbox({
      displayName: 'Clear Notes',
      description: 'Remove the task notes. Leave Notes empty when this is on.',
      required: false,
      defaultValue: false,
    }),
    clear_due: Property.Checkbox({
      displayName: 'Remove Due Date',
      description: 'Remove the due date from the task. Leave Due Date empty when this is on.',
      required: false,
      defaultValue: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description:
        'Task status. To simply complete a task prefer Mark Task Complete; set needsAction here to reopen a completed task. A mapped value is matched ignoring case, spaces, dashes and underscores; any other value is ignored and the other fields are still updated.',
      required: false,
      options: {
        options: [
          { label: 'Needs Action', value: 'needsAction' },
          { label: 'Completed', value: 'completed' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    const { tasks_list, task_id, title, notes, due, status, clear_notes, clear_due } =
      propsValue;
    const hasNotes = notes !== undefined && notes !== null && notes !== '';
    const hasDue = due !== undefined && due !== null && due !== '';
    if (clear_notes === true && hasNotes) {
      throw new Error('Turn off Clear Notes or leave Notes empty; both were set.');
    }
    if (clear_due === true && hasDue) {
      throw new Error('Turn off Remove Due Date or leave Due Date empty; both were set.');
    }

    const patch: TaskPatch = {};
    if (title !== undefined && title !== null && title !== '') {
      patch.title = title;
    }
    if (clear_notes === true) {
      patch.notes = null;
    } else if (hasNotes) {
      patch.notes = notes;
    }
    if (clear_due === true) {
      patch.due = null;
    } else if (hasDue) {
      patch.due = `${new Date(due).toISOString().split('T')[0]}T00:00:00Z`;
    }
    const parsedStatus = parseStatus({ status });
    if (parsedStatus !== undefined) {
      patch.status = parsedStatus;
    }

    const response = await httpClient.sendRequest<Task>({
      method: HttpMethod.PATCH,
      url: `${googleTasksCommon.baseUrl}/tasks/v1/lists/${encodeURIComponent(String(tasks_list).trim())}/tasks/${encodeURIComponent(String(task_id).trim())}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: auth.access_token,
      },
      body: patch,
    });

    return response.body;
  },
});

function parseStatus({ status }: { status: unknown }): TaskStatus | undefined {
  if (typeof status !== 'string') {
    return undefined;
  }
  const normalized = status.replace(/[\s_-]+/g, '').toLowerCase();
  if (normalized === 'needsaction') {
    return TaskStatus.NEEDS_ACTION;
  }
  if (normalized === 'completed') {
    return TaskStatus.COMPLETED;
  }
  return undefined;
}

type TaskPatch = {
  title?: string;
  notes?: string | null;
  due?: string | null;
  status?: TaskStatus;
};
