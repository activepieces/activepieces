import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeFields } from '../common/fields';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const createDeal = createAction({
  auth: ninjapipeAuth,
  name: 'create_deal',
  classification: 'WRITE',
  displayName: 'Create Deal',
  description: 'Creates a deal.',
  audience: 'human',
  aiMetadata: {
    description: 'Create a NinjaPipe deal. Required: name. Not idempotent: each call creates another deal.',
    idempotent: false,
  },
  outputSchema: ninjapipeSchemas.deal,
  propertyGroups: [
    { key: 'deal', display: 'section', label: 'Deal', icon: 'tag', props: ['name', 'value', 'status'] },
    { key: 'people', display: 'section', label: 'People and Company', icon: 'users', props: ['contactId', 'companyId', 'owner'] },
  ],
  props: {
    name: Property.ShortText({ displayName: 'Name', placeholder: 'Enterprise plan', required: true }),
    value: Property.Number({ displayName: 'Value', required: false, width: 'half' }),
    status: ninjapipeProps.staticDropdown({ displayName: 'Status', values: ['Open', 'In Progress', 'Won', 'Lost'], width: 'half' }),
    contactId: ninjapipeProps.contactOptional({ description: 'Contact linked to the deal. Type to search.' }),
    companyId: ninjapipeProps.companyOptional({ description: 'Company linked to the deal. Type to search.' }),
    owner: ninjapipeProps.member({ displayName: 'Owner', description: 'Workspace member who owns the deal.' }),
    customFields: ninjapipeProps.customFields({ update: false }),
  },
  async run(context) {
    const p = context.propsValue;
    const body = ninjapipeFields.compact({
      name: p.name,
      value: ninjapipeFields.toNumber({ value: p.value, field: 'Value' }),
      status: p.status,
      owner_id: p.owner,
      contact_id: p.contactId,
      company_id: p.companyId,
      fields: ninjapipeFields.readCustomFields(p.customFields),
    });
    return ninjapipeClient.sendRecord({
      auth: ninjapipeClient.readAuth(context.auth),
      method: HttpMethod.POST,
      path: '/deals',
      body,
      operation: 'create deal',
    });
  },
});
