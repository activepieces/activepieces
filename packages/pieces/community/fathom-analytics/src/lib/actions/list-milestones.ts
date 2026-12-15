import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomList, FathomMilestone } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const listMilestones = createAction({
  name: 'list_milestones',
  displayName: 'List Milestones',
  description: 'List the milestones (dated annotations) on a site, oldest first.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'List the milestones on a Fathom Analytics site, by site ID. A milestone is a named date marker on the dashboard (e.g. "Launch"). Returns milestone IDs, names and dates. When has_more is true, call again with starting_after set to the last milestone ID. Read-only and safe to repeat.',
    idempotent: true,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.milestoneList,
  props: {
    site_id: fathomProps.site(),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number of milestones to return (1–100). Default is 10.',
      required: false,
      defaultValue: 10,
    }),
    starting_after: Property.ShortText({
      displayName: 'Starting After (Cursor)',
      description: 'Cursor for the next page — the last milestone ID from the previous page.',
      required: false,
    }),
    ending_before: Property.ShortText({
      displayName: 'Ending Before (Cursor)',
      description: 'Cursor for the previous page — the first milestone ID from the current page.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    if (propsValue.starting_after?.trim() && propsValue.ending_before?.trim()) {
      throw new Error('Fill in either Starting After or Ending Before, not both.');
    }
    return fathomClient.request<FathomList<FathomMilestone>>({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: ['sites', fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' }), 'milestones'],
      query: {
        limit: fathomInput.parseLimit({ value: propsValue.limit, max: 100, label: 'Limit' }),
        starting_after: propsValue.starting_after?.trim(),
        ending_before: propsValue.ending_before?.trim(),
      },
      operation: 'list milestones',
    });
  },
});
