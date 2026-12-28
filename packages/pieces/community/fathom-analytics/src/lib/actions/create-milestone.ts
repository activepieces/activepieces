import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomMilestone } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const createMilestone = createAction({
  name: 'create_milestone',
  displayName: 'Create Milestone',
  description: 'Add a milestone (a named date marker) to a site\'s dashboard.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Add a milestone to a Fathom Analytics site: a name (up to 30 characters) shown on the dashboard graph at a date (YYYY-MM-DD), e.g. a launch or campaign start. Returns the new milestone ID. Not idempotent: each call adds another milestone, even with the same name and date.',
    idempotent: false,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.milestone,
  props: {
    site_id: fathomProps.site(),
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
    const siteId = fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' });
    return fathomClient.request<FathomMilestone>({
      token: auth.secret_text,
      method: HttpMethod.POST,
      path: ['sites', siteId, 'milestones'],
      body: fathomInput.milestoneBody({ name: propsValue.name, milestoneDate: propsValue.milestone_date }),
      operation: 'create the milestone',
    });
  },
});
