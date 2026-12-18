import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { lemlistAuth } from '../common/constants';
import { lemlistLeads } from '../common/requests';
import { lemlistSchemas } from '../common/schemas';

export const addCustomVariablesOnLead = createAction({
  auth: lemlistAuth,
  name: 'addCustomVariablesOnLead',
  classification: 'WRITE',
  displayName: 'Add Custom Variables to Lead',
  description: 'Create new custom variables on a lead.',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates new custom variables on one lead (Lemlist lead ID lea_...) and sets their values. Names must be new: the call fails with a conflict if a name matches a default field (email, firstName, lastName, picture, phone, linkedinUrl, companyName, companyDomain, icebreaker) or an existing custom variable; use Update Lead Variables to change existing values. company-prefixed names write to the shared company record. Not idempotent: a second run with the same names fails.',
    idempotent: false,
  },
  props: {
    leadId: Property.ShortText({
      displayName: 'Lead ID',
      description: "The lead's ID, from Add Lead to Campaign or Find Lead by Email.",
      placeholder: 'lea_8xJSc7sV7ggpiVnXe',
      required: true,
    }),
    customVariables: Property.Object({
      displayName: 'Custom Variables',
      description: 'Variable names and values. Names must not already exist on the lead.',
      required: true,
    }),
  },
  outputSchema: lemlistSchemas.variables,
  async run({ auth, propsValue }) {
    return lemlistLeads.writeLeadVariables({
      apiKey: auth.secret_text,
      leadId: propsValue.leadId,
      variables: propsValue.customVariables,
      method: HttpMethod.POST,
    });
  },
});
