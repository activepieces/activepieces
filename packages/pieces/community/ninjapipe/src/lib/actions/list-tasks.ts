import { createAction, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeProps } from '../common/props';
import { ninjapipeRecords } from '../common/records';
import { ninjapipeTasks } from '../common/task-props';
import { ninjapipeSchemas } from '../output-schemas';

export const listTasks = createAction({
  auth: ninjapipeAuth,
  name: 'list_tasks',
  classification: 'SEARCH',
  displayName: 'List Tasks',
  description: 'Lists the tasks of a project, with optional filters.',
  audience: 'human',
  aiMetadata: { description: 'List all tasks of a NinjaPipe project, with optional status, priority, parent and root-only filters. Read-only.', idempotent: true },
  outputSchema: ninjapipeSchemas.taskList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['projectId', 'statusFilter', 'priorityFilter', 'parentId', 'rootOnly'] },
    { key: 'sort', display: 'section', label: 'Sort', icon: 'sliders', props: ['sortBy', 'sortOrder'] },
  ],
  props: {
    projectId: ninjapipeProps.projectRequired(),
    statusFilter: ninjapipeProps.staticDropdown({ displayName: 'Status', values: ninjapipeTasks.TASK_STATUSES, width: 'half' }),
    priorityFilter: ninjapipeProps.staticDropdown({ displayName: 'Priority', values: ninjapipeTasks.TASK_PRIORITIES, width: 'half' }),
    parentId: Property.ShortText({ displayName: 'Parent Task ID', required: false, description: 'Only subtasks of this task. Use a Task ID from a List Tasks step.' }),
    rootOnly: Property.Checkbox({ displayName: 'Root Tasks Only', description: 'Leaves out subtasks. Ignored when Parent Task ID is set.', required: false, defaultValue: false }),
    sortBy: ninjapipeProps.sortBy({ fields: { created_at: 'Date Created', updated_at: 'Date Updated', due_date: 'Due Date', title: 'Title', priority: 'Priority', order_index: 'Manual Order' }, defaultLabel: 'Manual Order' }),
    sortOrder: ninjapipeProps.sortOrder({ defaultLabel: 'Ascending' }),
  },
  async run(context) {
    const p = context.propsValue;
    return ninjapipeRecords.listUnpaged({
      auth: ninjapipeClient.readAuth(context.auth),
      path: `/projects/${ninjapipeClient.pathId({ value: p.projectId, field: 'Project' })}/tasks`,
      query: { status: p.statusFilter, priority: p.priorityFilter, parent_id: ninjapipeTasks.parentFilter({ parentId: p.parentId, rootOnly: p.rootOnly }), sort_by: p.sortBy, sort_order: p.sortOrder },
      operation: 'list tasks',
    });
  },
});
