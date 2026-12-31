import { createAction, Property } from '@activepieces/pieces-framework';
import { lemlistAuth } from '../common/constants';
import { campaignsDropdown } from '../common/props';
import { lemlistLeads } from '../common/requests';
import { lemlistSchemas } from '../common/schemas';

export const pauseLeadFromAllOrSpecificCampaigns = createAction({
  auth: lemlistAuth,
  name: 'pauseLeadFromAllOrSpecificCampaigns',
  classification: 'WRITE',
  displayName: 'Pause Lead',
  description: "Pause a lead's outreach in one campaign or all of them.",
  audience: 'human',
  aiMetadata: {
    description:
      'Pauses outreach for a lead, identified by email, in one campaign or, with no campaign, in all campaigns. Reversible with Resume. Idempotent.',
    idempotent: true,
  },
  props: {
    campaignId: campaignsDropdown({
      refreshers: ['auth'],
      required: false,
      description: 'Leave empty to pause the lead in every campaign.',
    }),
    email: Property.ShortText({
      displayName: 'Lead Email',
      placeholder: 'jane@acme.com',
      required: true,
    }),
  },
  outputSchema: lemlistSchemas.leadList,
  async run({ auth, propsValue }) {
    return lemlistLeads.setLeadPaused({
      apiKey: auth.secret_text,
      lead: propsValue.email,
      campaignId: propsValue.campaignId,
      paused: true,
    });
  },
});
