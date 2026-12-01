import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { argorantAuth } from '../auth';
import { argorantRequest } from '../common/client';
import { argorantProps } from '../common/props';

export const addLeadToCampaignAction = createAction({
  auth: argorantAuth,
  name: 'add_lead_to_campaign',
  displayName: 'Add Lead to Campaign',
  description: 'Add a person to an Argorant campaign. Duplicates and blocked addresses are skipped by Argorant.',
  props: {
    campaign_id: argorantProps.campaignDropdown({ required: true, description: 'The campaign to add the lead to.' }),
    email: Property.ShortText({ displayName: 'Email', required: true }),
    first_name: Property.ShortText({ displayName: 'First Name', required: false }),
    last_name: Property.ShortText({ displayName: 'Last Name', required: false }),
    company: Property.ShortText({ displayName: 'Company', required: false }),
    title: Property.ShortText({ displayName: 'Job Title', required: false }),
    custom_fields: Property.Object({
      displayName: 'Custom Fields',
      description: 'Extra values for personal lines in your emails, e.g. {"icebreaker": "..."}.',
      required: false,
    }),
    keep_given_address: Property.Checkbox({
      displayName: 'Keep Address As Given',
      description: 'Add the address exactly as given, without swapping it for a better address of the same person.',
      required: false,
      defaultValue: false,
    }),
  },
  async run(context) {
    const p = context.propsValue;
    const row: Record<string, unknown> = { email: p.email.trim() };
    for (const key of ['first_name', 'last_name', 'company', 'title'] as const) {
      const value = p[key];
      if (value) {
        row[key] = value;
      }
    }
    if (p.custom_fields && Object.keys(p.custom_fields).length > 0) {
      row['custom_fields'] = p.custom_fields;
    }
    return argorantRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/campaigns/${encodeURIComponent(p.campaign_id)}/leads`,
      body: { rows: [row], keep_given_address: p.keep_given_address ?? false },
    });
  },
});
