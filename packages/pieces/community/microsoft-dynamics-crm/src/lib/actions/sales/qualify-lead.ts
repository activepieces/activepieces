import { Property, createAction } from '@activepieces/pieces-framework';
import { dynamicsCRMAuth } from '../../auth';
import { makeClient } from '../../common/client';
import { odata } from '../../common/odata';
import { qualifyLeadOutputSchema } from '../../common/output-schemas';
import { dynamicsProps } from '../../common/props';
import { salesEntities } from '../../common/sales-entities';

export const qualifyLeadAction = createAction({
  auth: dynamicsCRMAuth,
  name: 'qualify_lead',
  classification: 'WRITE',
  displayName: 'Qualify Lead',
  description:
    'Qualifies a lead and optionally creates an account, contact and opportunity from it. The lead is closed as Qualified.',
  audience: 'human',
  aiMetadata: {
    description:
      'Qualifies an open Dynamics 365 lead, closing it and creating the chosen account, contact and opportunity. Not idempotent: a qualified lead cannot be qualified again.',
    idempotent: false,
  },
  props: {
    leadId: dynamicsProps.fixedRecordDropdown({
      entitySet: 'leads',
      displayName: 'Lead',
      description: 'The open lead to qualify.',
      required: true,
    }),
    createAccount: Property.Checkbox({
      displayName: 'Create Account',
      description: "From the lead's company, or links its existing parent account.",
      required: false,
      defaultValue: true,
    }),
    createContact: Property.Checkbox({
      displayName: 'Create Contact',
      description: "From the lead's name and contact details.",
      required: false,
      defaultValue: true,
    }),
    createOpportunity: Property.Checkbox({
      displayName: 'Create Opportunity',
      description: 'Create an opportunity from the lead.',
      required: false,
      defaultValue: true,
      reveals: ['existingAccountId'],
    }),
    existingAccountId: dynamicsProps.fixedRecordDropdown({
      entitySet: 'accounts',
      displayName: 'Opportunity Account',
      description: "Use this account as the opportunity's customer.",
      required: false,
    }),
  },
  propertyGroups: [
    { key: 'lead', display: 'section', label: 'Lead', icon: 'user', props: ['leadId'] },
    { key: 'create', display: 'section', label: 'Create from the lead', icon: 'users', props: ['createAccount', 'createContact', 'createOpportunity'] },
  ],
  outputSchema: qualifyLeadOutputSchema,
  async run(context) {
    const { leadId, createAccount, createContact, createOpportunity, existingAccountId } = context.propsValue;
    const id = odata.requireGuid({ value: leadId, label: 'Lead' });
    return await salesEntities.qualifyLead({
      client: makeClient(context.auth),
      leadId: id,
      createAccount: createAccount !== false,
      createContact: createContact !== false,
      createOpportunity: createOpportunity !== false,
      existingAccountId: dynamicsProps.readString(existingAccountId),
    });
  },
});
