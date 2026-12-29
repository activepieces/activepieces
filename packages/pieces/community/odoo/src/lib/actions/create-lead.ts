import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { odooAuth } from '../auth';
import { OdooClient } from '../common/client';
import { odooOperations } from '../common/operations';
import { odooProps } from '../common/props';
import { odooDates, odooInput } from '../common/values';
import { createdLeadOutputSchema } from '../output-schemas';

export const createLeadAction = createAction({
  auth: odooAuth,
  name: 'create_lead',
  classification: 'WRITE',
  displayName: 'Create Lead or Opportunity',
  description: 'Create a lead or opportunity in Odoo CRM.',
  audience: 'human',
  aiMetadata: {
    description:
      'Creates one Odoo CRM record (crm.lead) as a lead or an opportunity, with optional customer, contact details, revenue, stage, salesperson and team. Needs the CRM app. Not idempotent: each call creates a new record. If read_back_error is set, the record was created but could not be read back: do not create it again; open it with Get Record using the returned id.',
    idempotent: false,
  },
  outputSchema: createdLeadOutputSchema,
  propertyGroups: [
    { key: 'lead', display: 'section', label: 'Lead', icon: 'tag', props: ['name', 'lead_type'] },
    { key: 'customer', display: 'section', label: 'Customer', icon: 'user', props: ['customer_help', 'partner_id', 'contact_name', 'partner_name', 'email_from', 'phone'] },
    { key: 'deal', display: 'section', label: 'Deal', icon: 'sliders', props: ['expected_revenue', 'date_deadline', 'stage_id', 'team_id', 'user_id'] },
    { key: 'notes', display: 'section', label: 'Notes', icon: 'text', props: ['description'] },
  ],
  props: {
    name: Property.ShortText({
      displayName: 'Title',
      placeholder: 'Website: 20 office chairs',
      required: true,
    }),
    lead_type: Property.StaticDropdown({
      displayName: 'Type',
      description: 'Choose Lead only when Leads are turned on in CRM settings.',
      required: false,
      defaultValue: 'opportunity',
      options: {
        options: [
          { label: 'Opportunity', value: 'opportunity' },
          { label: 'Lead', value: 'lead' },
        ],
      },
    }),
    customer_help: Property.MarkDown({
      value: 'Pick an existing customer, or type the contact details below.',
      variant: MarkdownVariant.INFO,
    }),
    partner_id: odooProps.fixedModelDropdown({
      model: 'res.partner',
      displayName: 'Customer',
      description: 'An existing contact or company.',
      required: false,
    }),
    contact_name: Property.ShortText({ displayName: 'Contact Name', required: false, width: 'half' }),
    partner_name: Property.ShortText({ displayName: 'Company Name', description: 'Used when no customer is picked.', required: false, width: 'half' }),
    email_from: Property.ShortText({ displayName: 'Email', placeholder: 'jane@example.com', required: false, width: 'half' }),
    phone: Property.ShortText({ displayName: 'Phone', placeholder: '+1 555 0100', required: false, width: 'half' }),
    expected_revenue: Property.Number({ displayName: 'Expected Revenue', required: false, width: 'half' }),
    stage_id: odooProps.fixedModelDropdown({
      model: 'crm.stage',
      displayName: 'Stage',
      description: 'Empty: the first stage.',
      required: false,
    }),
    user_id: odooProps.fixedModelDropdown({
      model: 'res.users',
      displayName: 'Salesperson',
      description: 'Empty: the connected user.',
      required: false,
      domain: [['share', '=', false]],
    }),
    team_id: odooProps.fixedModelDropdown({
      model: 'crm.team',
      displayName: 'Sales Team',
      description: 'The team that owns the opportunity.',
      required: false,
    }),
    date_deadline: Property.DateTime({ displayName: 'Expected Closing', required: false, width: 'half' }),
    description: Property.LongText({ displayName: 'Notes', required: false }),
  },
  async run(context) {
    const p = context.propsValue;
    const values = odooInput.definedOnly({
      name: p.name,
      type: p.lead_type === 'lead' ? 'lead' : 'opportunity',
      partner_id: odooInput.optionalId({ value: p.partner_id, label: 'Customer' }),
      contact_name: odooInput.optionalText(p.contact_name),
      partner_name: odooInput.optionalText(p.partner_name),
      email_from: odooInput.optionalText(p.email_from),
      phone: odooInput.optionalText(p.phone),
      expected_revenue: odooInput.toOptionalNumber({ value: p.expected_revenue, label: 'Expected Revenue' }),
      stage_id: odooInput.optionalId({ value: p.stage_id, label: 'Stage' }),
      user_id: odooInput.optionalId({ value: p.user_id, label: 'Salesperson' }),
      team_id: odooInput.optionalId({ value: p.team_id, label: 'Sales Team' }),
      date_deadline: odooDates.inputToOdooDate({ value: p.date_deadline, label: 'Expected Closing' }),
      description: odooInput.optionalText(p.description),
    });
    const client = OdooClient.fromAuth({ auth: context.auth.props });
    return odooOperations.createLead({ client, values });
  },
});
