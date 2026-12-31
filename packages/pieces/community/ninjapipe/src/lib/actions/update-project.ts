import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeFields } from '../common/fields';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const updateProject = createAction({
  auth: ninjapipeAuth,
  name: 'update_project',
  classification: 'WRITE',
  displayName: 'Update Project',
  description: 'Updates a project. Fields left blank keep their value; use Clear Fields to empty them.',
  audience: 'both',
  aiMetadata: {
    description: 'Update a NinjaPipe project by ID. Only filled fields change and Clear Fields empties fields. Re-running with the same input gives the same result.',
    idempotent: true,
  },
  outputSchema: ninjapipeSchemas.project,
  propertyGroups: [
    { key: 'record', display: 'section', label: 'Project to Update', icon: 'text', props: ['projectId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'text', props: ['updateInfo', 'name', 'description', 'status', 'priority', 'dueDate'] },
    { key: 'team', display: 'section', label: 'Team and Tags', icon: 'users', props: ['team', 'tags'] },
  ],
  props: {
    projectId: ninjapipeProps.projectRequired(),
    updateInfo: ninjapipeProps.updateInfo(),
    name: Property.ShortText({ displayName: 'Name', required: false }),
    description: Property.LongText({ displayName: 'Description', required: false }),
    status: ninjapipeProps.staticDropdown({ displayName: 'Status', values: ['Planning', 'In Progress', 'Completed', 'On Hold', 'Cancelled'], width: 'half' }),
    priority: ninjapipeProps.staticDropdown({ displayName: 'Priority', values: ['High', 'Medium', 'Low'], width: 'half' }),
    dueDate: Property.DateTime({ displayName: 'Due Date', description: 'Only the date is used, in UTC.', placeholder: '2026-12-31', required: false }),
    team: Property.Array({ displayName: 'Team Member IDs', description: 'Member IDs, like the Owner ID in the output of a Get Contact step.', required: false }),
    tags: Property.Array({ displayName: 'Tags', required: false }),
    clearFields: ninjapipeProps.clearFields({ fields: { description: 'Description', due_date: 'Due Date' } }),
  },
  async run(context) {
    const auth = ninjapipeClient.readAuth(context.auth);
    const p = context.propsValue;
    const path = `/projects/${ninjapipeClient.pathId({ value: p.projectId, field: 'Project' })}`;
    const changes = ninjapipeFields.compact({
      name: p.name,
      description: p.description,
      status: p.status,
      priority: p.priority,
      due_date: ninjapipeFields.toDateOnly({ value: p.dueDate, field: 'Due Date' }),
      team: ninjapipeFields.toStringList(p.team),
      tags: ninjapipeFields.toStringList(p.tags),
    });
    const body = ninjapipeFields.requireChanges({ body: ninjapipeFields.withClears({ body: changes, clear: p.clearFields }), what: 'project' });
    return ninjapipeClient.sendRecord({ auth, method: HttpMethod.PUT, path, body, operation: 'update project' });
  },
});
