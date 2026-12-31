import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeFields } from '../common/fields';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const updateCompany = createAction({
  auth: ninjapipeAuth,
  name: 'update_company',
  classification: 'WRITE',
  displayName: 'Update Company',
  description: 'Updates a company. Fields left blank keep their value; use Clear Fields to empty them.',
  audience: 'human',
  aiMetadata: {
    description: 'Update a NinjaPipe company by ID. Only filled fields change and Clear Fields empties fields; custom fields are merged with the existing ones. Re-running with the same input gives the same result.',
    idempotent: true,
  },
  outputSchema: ninjapipeSchemas.company,
  propertyGroups: [
    { key: 'record', display: 'section', label: 'Company to Update', icon: 'tag', props: ['companyId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'text', props: ['updateInfo', 'name', 'website', 'industry'] },
    { key: 'reach', display: 'section', label: 'Contact Details', icon: 'inbox', props: ['email', 'phone'] },
    { key: 'crm', display: 'section', label: 'CRM Details', icon: 'sliders', props: ['status', 'owner'] },
  ],
  props: {
    companyId: ninjapipeProps.companyRequired(),
    updateInfo: ninjapipeProps.updateInfo({ hasCustomFields: true }),
    name: Property.ShortText({ displayName: 'Name', required: false }),
    website: Property.ShortText({ displayName: 'Website', placeholder: 'https://acme.example', required: false }),
    industry: Property.ShortText({ displayName: 'Industry', placeholder: 'Software', required: false }),
    email: Property.ShortText({ displayName: 'Email', placeholder: 'jane@example.com', required: false }),
    phone: Property.ShortText({ displayName: 'Phone', placeholder: '+15550001', required: false }),
    status: Property.ShortText({ displayName: 'Status', placeholder: 'Active', required: false }),
    owner: ninjapipeProps.member({ displayName: 'Owner', description: 'Workspace member who owns the company.' }),
    customFields: ninjapipeProps.customFields({ update: true }),
    clearFields: ninjapipeProps.clearFields({ fields: { email: 'Email', phone: 'Phone', website: 'Website', industry: 'Industry', status: 'Status' } }),
  },
  async run(context) {
    const auth = ninjapipeClient.readAuth(context.auth);
    const p = context.propsValue;
    const path = `/companies/${ninjapipeClient.pathId({ value: p.companyId, field: 'Company' })}`;
    const fields = await ninjapipeFields.mergeCustomFields({ auth, path, fields: p.customFields, operation: 'read company' });
    const changes = ninjapipeFields.compact({
      name: p.name,
      email: p.email,
      phone: p.phone,
      website: p.website,
      industry: p.industry,
      status: p.status,
      owner_id: p.owner,
      fields,
    });
    const body = ninjapipeFields.requireChanges({ body: ninjapipeFields.withClears({ body: changes, clear: p.clearFields }), what: 'company' });
    return ninjapipeClient.sendRecord({ auth, method: HttpMethod.PUT, path, body, operation: 'update company' });
  },
});
