import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';
import {
  MarkdownVariant,
  Property,
  createAction,
} from '@activepieces/pieces-framework';
import { clickupAuth } from '../../auth';
import { callClickUpApi, clickupCommon } from '../../common';
import { ClickupTask } from '../../common/models';
import { filterTimeEntriesOutputSchema } from '../../output-schemas';
import { timeEntriesQuery } from '../time-tracking/time-entries-query';

export const filterClickupWorkspaceTimeEntries = createAction({
  auth: clickupAuth,
  name: 'list_workspace_time_entries',
  classification: 'SEARCH',
  displayName: 'List Time Entries',
  description: 'List time tracked in a workspace, by date, place and person.',
  audience: 'human',
  aiMetadata: { description: 'List tracked time entries across a ClickUp workspace, optionally narrowed by date range, assignee, and a single scope (task, list, folder, or space). Pick this to report on or audit logged time; it is read-only and idempotent. Scope filters are mutually exclusive, with task taking precedence over list, folder, then space. Without dates it covers the last 30 days; an end date alone starts 30 days before it. Without an assignee only the entries of the connected user are returned.', idempotent: true },
  propertyGroups: [
    {
      key: 'scope',
      display: 'section',
      label: 'Search In',
      icon: 'inbox',
      props: [
        'workspace_id',
        'scope_info',
        'space_id',
        'folder_id',
        'list_id',
        'task_id',
      ],
    },
    {
      key: 'time',
      display: 'section',
      label: 'Time Window',
      icon: 'calendar',
      props: ['start_date', 'end_date'],
    },
    {
      key: 'people',
      display: 'section',
      label: 'People',
      icon: 'users',
      props: ['assignee'],
    },
  ],
  props: {
    workspace_id: clickupCommon.workspace_id(true),
    scope_info: Property.MarkDown({
      value:
        'Leave these empty to cover the whole workspace. The most specific one you pick is used.',
      variant: MarkdownVariant.INFO,
    }),
    space_id: clickupCommon.space_id(false),
    folder_id: clickupCommon.folder_id(false),
    list_id: clickupCommon.list_id(false),
    task_id: clickupCommon.task_id(false, 'Task'),
    start_date: Property.DateTime({
      displayName: 'Start Date',
      description: 'Entries from this moment on. Empty: 30 days before the End Date.',
      required: false,
      width: 'half',
    }),
    end_date: Property.DateTime({
      displayName: 'End Date',
      description: 'Entries up to this moment. Empty: now.',
      required: false,
      width: 'half',
    }),
    assignee: clickupCommon.assignee_id(
      false,
      'Assignees',
      'Whose entries to include. Empty: only yours.'
    ),
    include_task_tags: Property.Checkbox({
      displayName: 'Include Task Tags',
      description: "Add each task's tags to the results.",
      required: false,
      advanced: true,
      defaultValue: false,
    }),
    include_location_names: Property.Checkbox({
      displayName: 'Include Location Names',
      description: 'Add list, folder and space names to the results.',
      required: false,
      advanced: true,
      defaultValue: false,
    }),
  },
  outputSchema: filterTimeEntriesOutputSchema,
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
