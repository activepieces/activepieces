import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomMilestone } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const getMilestone = createAction({
  name: 'get_milestone',
  displayName: 'Get Milestone',
  description: 'Get one milestone on a site by its ID.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Get one milestone of a Fathom Analytics site by site ID and milestone ID: its name, date and timestamps. Get the IDs from List Sites and List Milestones. Read-only and safe to repeat.',
    idempotent: true,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.milestone,
  props: {
    site_id: fathomProps.site(),
    milestone_id: Property.ShortText({
      displayName: 'Milestone ID',
      description: 'The milestone ID, from List Milestones.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    return fathomClient.request<FathomMilestone>({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: [
        'sites',
        fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' }),
        'milestones',
        fathomInput.requireText({ value: propsValue.milestone_id, label: 'Milestone ID' }),
      ],
      operation: 'get the milestone',
    });
  },
});
