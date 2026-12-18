import { createAction, Property } from '@activepieces/pieces-framework';
import { lemlistAuth } from '../common/constants';
import { campaignsDropdown } from '../common/props';
import { lemlistLeads } from '../common/requests';
import { lemlistSchemas } from '../common/schemas';

export const resumeLeadFromAllOrSpecificCampaigns = createAction({
  auth: lemlistAuth,
  name: 'resumeLeadFromAllOrSpecificCampaigns',
  classification: 'WRITE',
  displayName: 'Resume Lead',
  description: "Resume a lead's outreach. Emails can go out right away.",
  audience: 'human',
  aiMetadata: {
    description:
      'Resumes outreach for a paused lead, identified by email, in one campaign or, with no campaign, in all campaigns. Resumed leads can receive real emails from running campaigns. Idempotent.',
    idempotent: true,
  },
  props: {
    campaignId: campaignsDropdown({
      refreshers: ['auth'],
      required: false,
      description: 'Leave empty to resume the lead in every campaign.',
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
      paused: false,
    });
  },
});
