import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeFields } from '../common/fields';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const updateDeal = createAction({
  auth: ninjapipeAuth,
  name: 'update_deal',
  classification: 'WRITE',
  displayName: 'Update Deal',
  description: 'Updates a deal. Fields left blank keep their value; use Clear Fields to empty them.',
  audience: 'human',
  aiMetadata: {
    description: 'Update a NinjaPipe deal by ID. Only filled fields change and Clear Fields empties fields; custom fields are merged with the existing ones. Re-running with the same input gives the same result.',
    idempotent: true,
  },
  outputSchema: ninjapipeSchemas.deal,
  propertyGroups: [
    { key: 'record', display: 'section', label: 'Deal to Update', icon: 'tag', props: ['dealId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'text', props: ['updateInfo', 'name', 'value', 'status'] },
    { key: 'people', display: 'section', label: 'People and Company', icon: 'users', props: ['contactId', 'companyId', 'owner'] },
  ],
  props: {
    dealId: ninjapipeProps.dealRequired(),
    updateInfo: ninjapipeProps.updateInfo({ hasCustomFields: true }),
    name: Property.ShortText({ displayName: 'Name', placeholder: 'Enterprise plan', required: false }),
    value: Property.Number({ displayName: 'Value', required: false, width: 'half' }),
    status: ninjapipeProps.staticDropdown({ displayName: 'Status', values: ['Open', 'In Progress', 'Won', 'Lost'], width: 'half' }),
    contactId: ninjapipeProps.contactOptional({ description: 'Contact linked to the deal. Type to search.' }),
    companyId: ninjapipeProps.companyOptional({ description: 'Company linked to the deal. Type to search.' }),
    owner: ninjapipeProps.member({ displayName: 'Owner', description: 'Workspace member who owns the deal.' }),
    customFields: ninjapipeProps.customFields({ update: true }),
    clearFields: ninjapipeProps.clearFields({ fields: { contact_id: 'Contact', company_id: 'Company' } }),
  },
  async run(context) {
    const auth = ninjapipeClient.readAuth(context.auth);
    const p = context.propsValue;
    const path = `/deals/${ninjapipeClient.pathId({ value: p.dealId, field: 'Deal' })}`;
    const fields = await ninjapipeFields.mergeCustomFields({ auth, path, fields: p.customFields, operation: 'read deal' });
    const changes = ninjapipeFields.compact({
      name: p.name,
      value: ninjapipeFields.toNumber({ value: p.value, field: 'Value' }),
      status: p.status,
      owner_id: p.owner,
      contact_id: p.contactId,
      company_id: p.companyId,
      fields,
    });
    const body = ninjapipeFields.requireChanges({ body: ninjapipeFields.withClears({ body: changes, clear: p.clearFields }), what: 'deal' });
    return ninjapipeClient.sendRecord({ auth, method: HttpMethod.PUT, path, body, operation: 'update deal' });
  },
});
