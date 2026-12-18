import { createAction, Property } from '@activepieces/pieces-framework';
import { lemlistAuth } from '../common/constants';
import { lemlistLeads } from '../common/requests';
import { lemlistSchemas } from '../common/schemas';

export const markLeadFromAllCampaignAsInterested = createAction({
  auth: lemlistAuth,
  name: 'markLeadFromAllCampaignAsInterested',
  classification: 'WRITE',
  displayName: 'Mark Lead as Interested in All Campaigns',
  description: 'Mark a lead as interested in every campaign it is in.',
  audience: 'both',
  aiMetadata: {
    description:
      'Sets the "interested" status on a lead, identified by email, in every Lemlist campaign the lead belongs to. Returns the updated lead records (one per campaign). For a single campaign use the per-campaign variant. Idempotent: re-running leaves the lead interested.',
    idempotent: true,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Lead Email',
      placeholder: 'jane@acme.com',
      required: true,
    }),
  },
  outputSchema: lemlistSchemas.leadList,
  async run({ auth, propsValue }) {
    return lemlistLeads.setInterestEverywhere({ apiKey: auth.secret_text, lead: propsValue.email, interested: true });
  },
});
