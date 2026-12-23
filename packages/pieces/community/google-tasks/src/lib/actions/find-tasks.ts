import { createAction, Property } from '@activepieces/pieces-framework';
import { findTasks, googleTasksCommon } from '../common';
import { googleTasksAuth } from '../auth';
import { googleTasksFindTasksOutputSchema } from '../output-schemas';

export const googleTasksFindTasksAction = createAction({
  auth: googleTasksAuth,
  name: 'find_tasks',
  classification: 'SEARCH',
  displayName: 'Find Tasks',
  description:
    'Search and list tasks in a task list, including tasks assigned to you, with optional date-range and status filters.',
  audience: 'ai',
  aiMetadata: {
    description:
      'List tasks in a task list (including tasks assigned to you from Docs or Chat, and tasks completed in the Google Tasks apps when completed tasks are included), filtered by due/completed/updated date ranges and status. Returns every match up to max_results (default and hard cap 1000; 0 or less counts as not set); when more exist, or the list is too slow to read in one call, truncated is true and the page can hold fewer tasks than max_results; pass next_page_token as page_token with the same filters and repeat while truncated is true. On the last page next_page_token is "#END"; passing "#END" returns no tasks without calling Google. Keep max_results at 25 or less and page: a bigger page can be shortened before you see it, while count and next_page_token still describe the whole page. The piece is otherwise write-only — call this first to find a task\'s id before completing, updating, or deleting it. Read-only.',
    idempotent: true,
  },
  outputSchema: googleTasksFindTasksOutputSchema,
  props: {
    tasks_list: googleTasksCommon.tasksList,
    show_completed: Property.Checkbox({
      displayName: 'Show Completed',
      description: 'Include completed tasks in results. Defaults to true.',
      required: false,
      defaultValue: true,
    }),
    show_hidden: Property.Checkbox({
      displayName: 'Show Hidden',
      description:
        'Has no effect: hidden tasks (completed in the Google Tasks apps, or cleared) are returned while Show Completed is on and never while it is off.',
      required: false,
      defaultValue: false,
    }),
    due_min: Property.DateTime({
      displayName: 'Due Date From',
      description:
        'Return tasks due on or after this date. RFC 3339 timestamp, e.g. 2026-06-01T00:00:00Z.',
      required: false,
    }),
    due_max: Property.DateTime({
      displayName: 'Due Date To',
      description:
        'Return tasks due before this date (exclusive). RFC 3339 timestamp, e.g. 2026-07-01T00:00:00Z.',
      required: false,
    }),
    completed_min: Property.DateTime({
      displayName: 'Completed Date From',
      description:
        'Return tasks completed on or after this date. RFC 3339 timestamp.',
      required: false,
    }),
    completed_max: Property.DateTime({
      displayName: 'Completed Date To',
      description:
        'Return tasks completed before this date (exclusive). RFC 3339 timestamp.',
      required: false,
    }),
    updated_min: Property.DateTime({
      displayName: 'Updated Since',
      description:
        'Return tasks last modified on or after this date. Useful for "since last run" incremental reads. RFC 3339 timestamp.',
      required: false,
    }),
    max_results: Property.Number({
      displayName: 'Max Results',
      description:
        'Most tasks to return, 1–1000. Empty or 0 means up to 1000. A slow or very long list can return fewer with More Tasks Available true: pass Next Page Token as Page Token to read the rest.',
      required: false,
    }),
    page_token: Property.ShortText({
      displayName: 'Page Token',
      description:
        'Continue a previous search: map the Next Page Token from its output, with the same filters, and repeat while More Tasks Available is true. The last page returns #END; passing #END returns no tasks. Leave empty to start from the first task.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const startPageToken = propsValue.page_token?.trim();
    if (startPageToken === END_OF_RESULTS) {
      return { tasks: [], count: 0, truncated: false, next_page_token: END_OF_RESULTS };
    }
    const showCompleted = propsValue.show_completed !== false;
    const params: Record<string, string> = {
      showCompleted: String(showCompleted),
      showHidden: String(showCompleted || propsValue.show_hidden === true),
      showAssigned: 'true',
    };
    if (propsValue.due_min) {
      params['dueMin'] = new Date(propsValue.due_min).toISOString();
    }
    if (propsValue.due_max) {
      params['dueMax'] = new Date(propsValue.due_max).toISOString();
    }
    if (propsValue.completed_min) {
      params['completedMin'] = new Date(propsValue.completed_min).toISOString();
    }
    if (propsValue.completed_max) {
      params['completedMax'] = new Date(propsValue.completed_max).toISOString();
    }
    if (propsValue.updated_min) {
      params['updatedMin'] = new Date(propsValue.updated_min).toISOString();
    }
    const maxResults = propsValue.max_results;
    const limit =
      typeof maxResults === 'number' && maxResults >= 1
        ? Math.min(Math.floor(maxResults), MAX_TASKS)
        : MAX_TASKS;

    const { tasks, nextPageToken } = await findTasks({
      auth,
      taskListId: propsValue.tasks_list,
      params,
      limit,
      startPageToken,
      deadlineMs: Date.now() + FIND_BUDGET_MS,
    });

    return {
      tasks,
      count: tasks.length,
      truncated: nextPageToken !== undefined,
      next_page_token: nextPageToken ?? END_OF_RESULTS,
    };
  },
});

const MAX_TASKS = 1000;
const FIND_BUDGET_MS = 120_000;
const END_OF_RESULTS = '#END';
