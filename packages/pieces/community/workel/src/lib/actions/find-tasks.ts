import { Property, createAction } from '@activepieces/pieces-framework';
import { workelAuth } from '../auth';
import { WorkelTask, workelClient } from '../common/client';
import { workelProps } from '../common/props';
import { workelValidation } from '../common/validation';

export const findTasks = createAction({
  auth: workelAuth,
  name: 'find_tasks',
  displayName: 'Find Tasks',
  description: 'Finds tasks by project, column, completion, due date or title.',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists Workel tasks matching the given filters (project, column, completed, due before/after, updated since) and optionally a case-insensitive title match applied after fetching. Returns an array of tasks (without descriptions; use Get Task for full detail). Read-only.',
    idempotent: true,
  },
  props: {
    project_id: workelProps.project({ required: false, description: 'Only tasks in this project.' }),
    column_id: workelProps.column({ required: false, description: 'Only tasks in this column.' }),
    title_contains: Property.ShortText({
      displayName: 'Title Contains',
      description: 'Case-insensitive text to match in the task title.',
      required: false,
    }),
    completed: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      defaultValue: 'any',
      options: {
        disabled: false,
        options: [
          { label: 'Any', value: 'any' },
          { label: 'Open', value: 'open' },
          { label: 'Completed', value: 'completed' },
        ],
      },
    }),
    due_after: Property.ShortText({
      displayName: 'Due After',
      description: 'YYYY-MM-DD. Exclusive: tasks due on this exact date are not included.',
      required: false,
    }),
    due_before: Property.ShortText({
      displayName: 'Due Before',
      description: 'YYYY-MM-DD. Exclusive: tasks due on this exact date are not included.',
      required: false,
    }),
    updated_since: Property.DateTime({
      displayName: 'Updated Since',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Max Results',
      description: 'Maximum number of tasks to return (default 100, max 1000).',
      required: false,
      defaultValue: 100,
    }),
  },
  async run({ auth, propsValue }) {
    const limit = Math.min(Math.max(Math.round(propsValue.limit ?? 100), 1), 1000);
    const status = propsValue.completed ?? 'any';
    const titleFilter = workelValidation.isBlank(propsValue.title_contains)
      ? undefined
      : String(propsValue.title_contains).toLowerCase();

    const tasks = await workelClient.paginate<WorkelTask>({
      apiKey: auth.secret_text,
      path: '/tasks',
      query: {
        project_id: propsValue.project_id,
        card_id: propsValue.column_id,
        completed: status === 'any' ? undefined : status === 'completed',
        due_after: workelValidation.normalizeDate({ value: propsValue.due_after, field: 'Due After' }),
        due_before: workelValidation.normalizeDate({ value: propsValue.due_before, field: 'Due Before' }),
        updated_since: propsValue.updated_since,
      },
      maxItems: titleFilter ? TITLE_SCAN_LIMIT : limit,
    });
    const matched = titleFilter
      ? tasks.filter((task) => task.title.toLowerCase().includes(titleFilter))
      : tasks;

    const results = matched.slice(0, limit).map(workelClient.flattenTask);
    return { found: results.length > 0, count: results.length, tasks: results };
  },
});

const TITLE_SCAN_LIMIT = 5000;
