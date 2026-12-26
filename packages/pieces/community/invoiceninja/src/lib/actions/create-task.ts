import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { invoiceninjaAuth } from '../common/auth';
import { invoiceNinjaClient } from '../common/client';
import { invoiceNinjaOutputSchemas } from '../common/output-schemas';
import { invoiceNinjaProps } from '../common/props';
import { invoiceNinjaTaskHelpers } from './ai/tasks-reports';

export const createTask = createAction({
  auth: invoiceninjaAuth,
  name: 'create_task',
  classification: 'WRITE',
  displayName: 'Create Task',
  description: 'Creates a billable task in Invoice Ninja.',
  audience: 'human',
  outputSchema: invoiceNinjaOutputSchemas.legacyTaskCreated,
  propertyGroups: [
    { key: 'task', display: 'section', label: 'Task', icon: 'tag', props: ['number', 'description'] },
    { key: 'billing', display: 'section', label: 'Billing', icon: 'users', props: ['client_id', 'project_id', 'rate'] },
  ],
  props: {
    number: Property.ShortText({
      displayName: 'Task Number',
      description: 'Must not already be used by another task.',
      placeholder: 'T-1042',
      required: true,
    }),
    client_id: invoiceNinjaProps.clientDropdown({ required: false }),
    project_id: invoiceNinjaProps.projectDropdown({ required: false }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'What the task is about.',
      placeholder: 'Design the new landing page',
      required: true,
    }),
    rate: Property.Number({
      displayName: 'Hourly Rate',
      description: 'Empty uses the default rate.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const body = invoiceNinjaTaskHelpers.taskBody(propsValue);
    if (body['description'] === undefined) throw new Error('Description is required.');
    if (body['number'] === undefined) throw new Error('Task Number is required.');
    return invoiceNinjaClient.envelopeOf(
      await invoiceNinjaClient.request({ auth: auth.props, method: HttpMethod.POST, path: '/tasks', body }),
    );
  },
});
