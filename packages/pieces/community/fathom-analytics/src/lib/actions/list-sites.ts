import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomList, FathomSite } from '../common/client';
import { fathomSchemas } from '../common/schemas';

export const listSites = createAction({
  name: 'list_sites',
  displayName: 'List Sites',
  description: 'Return a list of all sites this API key has access to.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'List the Fathom Analytics sites the API token can access, oldest first, with each site\'s ID, name, sharing setting and timezone. Use it to find a site ID before calling site-, event-, milestone- or stats actions. Returns one page; when has_more is true, call again with starting_after set to the last site ID. Read-only and safe to repeat.',
    idempotent: true,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.siteList,
  props: {
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number of sites to return (1–100). Default is 10.',
      required: false,
      defaultValue: 10,
    }),
    starting_after: Property.ShortText({
      displayName: 'Starting After (Cursor)',
      description: 'Cursor for forward pagination — the last site ID from the previous page.',
      required: false,
    }),
    ending_before: Property.ShortText({
      displayName: 'Ending Before (Cursor)',
      description: 'Cursor for backward pagination — the first site ID from the previous page.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    if (propsValue.starting_after?.trim() && propsValue.ending_before?.trim()) {
      throw new Error('Fill in either Starting After or Ending Before, not both.');
    }
    return fathomClient.request<FathomList<FathomSite>>({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: ['sites'],
      query: {
        limit: fathomInput.parseLimit({ value: propsValue.limit, max: 100, label: 'Limit' }),
        starting_after: propsValue.starting_after?.trim(),
        ending_before: propsValue.ending_before?.trim(),
      },
      operation: 'list sites',
    });
  },
});
