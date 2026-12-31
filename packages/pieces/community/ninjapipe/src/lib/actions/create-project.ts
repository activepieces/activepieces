import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeFields } from '../common/fields';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const createProject = createAction({
  auth: ninjapipeAuth,
  name: 'create_project',
  classification: 'WRITE',
  displayName: 'Create Project',
  description: 'Creates a project.',
  audience: 'both',
  aiMetadata: {
    description: 'Create a NinjaPipe project. Required: name. Not idempotent: each call creates another project.',
    idempotent: false,
  },
  outputSchema: ninjapipeSchemas.project,
  propertyGroups: [
    { key: 'project', display: 'section', label: 'Project', icon: 'text', props: ['name', 'description', 'status', 'priority', 'dueDate'] },
    { key: 'team', display: 'section', label: 'Team and Tags', icon: 'users', props: ['team', 'tags'] },
  ],
  props: {
    name: Property.ShortText({ displayName: 'Name', required: true }),
    description: Property.LongText({ displayName: 'Description', required: false }),
    status: ninjapipeProps.staticDropdown({ displayName: 'Status', values: ['Planning', 'In Progress', 'Completed', 'On Hold', 'Cancelled'], width: 'half' }),
    priority: ninjapipeProps.staticDropdown({ displayName: 'Priority', values: ['High', 'Medium', 'Low'], width: 'half' }),
    dueDate: Property.DateTime({ displayName: 'Due Date', description: 'Only the date is used, in UTC.', placeholder: '2026-12-31', required: false }),
    team: Property.Array({ displayName: 'Team Member IDs', description: 'Member IDs, like the Owner ID in the output of a Get Contact step.', required: false }),
    tags: Property.Array({ displayName: 'Tags', required: false }),
  },
  async run(context) {
    const p = context.propsValue;
    const body = ninjapipeFields.compact({
      name: p.name,
      description: p.description,
      status: p.status,
      priority: p.priority,
      due_date: ninjapipeFields.toDateOnly({ value: p.dueDate, field: 'Due Date' }),
      team: ninjapipeFields.toStringList(p.team),
      tags: ninjapipeFields.toStringList(p.tags),
    });
    return ninjapipeClient.sendRecord({
      auth: ninjapipeClient.readAuth(context.auth),
      method: HttpMethod.POST,
      path: '/projects',
      body,
      operation: 'create project',
    });
  },
});
