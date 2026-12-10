import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const deleteMilestone = createAction({
  name: 'delete_milestone',
  displayName: 'Delete Milestone',
  description: 'Delete a milestone from a site. This cannot be undone; analytics data is not affected.',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Delete a milestone from a Fathom Analytics site by site ID and milestone ID. Only the date marker is removed; analytics data is not affected. Cannot be undone. Not idempotent: a second call for the same milestone fails with not found.',
    idempotent: false,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.deleted,
  props: {
    site_id: fathomProps.site(),
    milestone_id: Property.ShortText({
      displayName: 'Milestone ID',
      description: 'The milestone ID, from List Milestones.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    return fathomClient.request<Record<string, unknown>>({
      token: auth.secret_text,
      method: HttpMethod.DELETE,
      path: [
        'sites',
        fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' }),
        'milestones',
        fathomInput.requireText({ value: propsValue.milestone_id, label: 'Milestone ID' }),
      ],
      operation: 'delete the milestone',
    });
  },
});
