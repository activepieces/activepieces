import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomMilestone } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const updateMilestone = createAction({
  name: 'update_milestone',
  displayName: 'Update Milestone',
  description: 'Change a milestone\'s name and date. Fathom needs both fields on every update.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Update a milestone on a Fathom Analytics site by site ID and milestone ID. Both the name (up to 30 characters) and the date (YYYY-MM-DD) are required and replace the current values; read the milestone first to keep a value. Repeating the call with the same values leaves it unchanged.',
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
    name: Property.ShortText({
      displayName: 'Name',
      description: 'The milestone name (up to 30 characters).',
      required: true,
    }),
    milestone_date: Property.ShortText({
      displayName: 'Milestone Date',
      description: 'The date of the milestone, YYYY-MM-DD.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    return fathomClient.request<FathomMilestone>({
      token: auth.secret_text,
      method: HttpMethod.POST,
      path: [
        'sites',
        fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' }),
        'milestones',
        fathomInput.requireText({ value: propsValue.milestone_id, label: 'Milestone ID' }),
      ],
      body: fathomInput.milestoneBody({ name: propsValue.name, milestoneDate: propsValue.milestone_date }),
      operation: 'update the milestone',
    });
  },
});
