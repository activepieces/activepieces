import { createAction, Property } from '@activepieces/pieces-framework';
import { lemlistAuth } from '../common/constants';
import { lemlistLeads } from '../common/requests';
import { lemlistSchemas } from '../common/schemas';

export const markLeadFromAllCampaignsAsNotInterested = createAction({
  auth: lemlistAuth,
  name: 'markLeadFromAllCampaignsAsNotInterested',
  classification: 'WRITE',
  displayName: 'Mark Lead as Not Interested in All Campaigns',
  description: 'Mark a lead as not interested in every campaign it is in.',
  audience: 'both',
  aiMetadata: {
    description:
      'Sets the "not interested" status on a lead, identified by email, in every Lemlist campaign the lead belongs to. Returns the updated lead records. For a single campaign use the per-campaign variant. Idempotent: re-running leaves the lead not interested.',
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
    return lemlistLeads.setInterestEverywhere({ apiKey: auth.secret_text, lead: propsValue.email, interested: false });
  },
});
