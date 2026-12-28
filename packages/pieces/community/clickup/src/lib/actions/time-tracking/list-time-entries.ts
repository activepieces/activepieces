import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { clickupAuth } from '../../auth';
import { callClickUpApi, clickupCommon } from '../../common';
import { ClickupTask } from '../../common/models';
import { listTimeEntriesOutputSchema } from '../../output-schemas';
import { timeEntriesQuery } from './time-entries-query';

export const clickupListTimeEntries = createAction({
  auth: clickupAuth,
  name: 'clickup_list_time_entries',
  classification: 'SEARCH',
  displayName: 'List Time Entries',
  description: 'Retrieves time entries filtered by start and end date.',
  audience: 'ai',
  aiMetadata: {
    description:
      'List tracked time entries across a ClickUp workspace, optionally narrowed by date range, assignee, and a single scope (task, list, folder, or space). Pick this to report on or audit logged time over a period; use Get Time Entry for one known entry ID or Get Running Time Entry for the timer in progress. Read-only and idempotent; scope filters are mutually exclusive (task takes precedence over list, folder, then space). Without dates it returns the last 30 days, and without an assignee only the entries of the connected user.',
    idempotent: true,
  },
  outputSchema: listTimeEntriesOutputSchema,
  props: {
    workspace_id: clickupCommon.workspace_id(true),

    start_date: Property.DateTime({
      displayName: 'Start date',
      description:
        'Entries from this moment on. Leave empty to start 30 days before the end date.',
      required: false,
    }),
    end_date: Property.DateTime({
      displayName: 'End date',
      description: 'Entries up to this moment. Leave empty for now.',
      required: false,
    }),

    space_id: clickupCommon.space_id(false),
    folder_id: clickupCommon.folder_id(false),
    list_id: clickupCommon.list_id(false),
    task_id: clickupCommon.task_id(false, 'Task'),

    assignee: clickupCommon.assignee_id(
      false,
      'Assignee Id',
      'The person who logged the time. Leave empty to get only the entries of the connected user.'
    ),

    include_task_tags: Property.Checkbox({
      displayName: 'Include task tags',
      description:
        'Include task tags in the response for time entries associated with tasks.',
      required: false,
      defaultValue: false,
    }),
    include_location_names: Property.Checkbox({
      displayName: 'Include location names',
      description:
        'Include the names of the List, Folder, and Space along with the list_id, folder_id, and space_id.',
      required: false,
      defaultValue: false,
    }),
  },
  async run(context) {
    const { workspace_id, space_id, folder_id, list_id, task_id, ...params } =
      context.propsValue;
    const query = timeEntriesQuery.build({
      assignee: params.assignee,
      startDate: params.start_date,
      endDate: params.end_date,
      taskId: task_id,
      listId: list_id,
      folderId: folder_id,
      spaceId: space_id,
      includeTaskTags: params.include_task_tags,
      includeLocationNames: params.include_location_names,
    });

    return (
      await callClickUpApi<ClickupTask>(
        HttpMethod.GET,
        `team/${workspace_id}/time_entries?${query}`,
        getAccessTokenOrThrow(context.auth),
        undefined,
        undefined,
        {
          'Content-Type': 'application/json',
        }
      )
    ).body;
  },
});
