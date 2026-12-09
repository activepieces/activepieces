import { createAction } from '@activepieces/pieces-framework';
import { clerkfieldAuth } from '../auth';
import { clerkfieldApi } from '../common/client';
import { clerkfieldProps } from '../common/props';

export const getCoverageAction = createAction({
  auth: clerkfieldAuth,
  name: 'get_coverage',
  classification: 'READ',
  displayName: 'Get Coverage',
  description: 'See which checks each state supports (business check, lookup by entity number, lien search, search by lender) and what each state leaves out.',
  audience: 'both',
  aiMetadata: {
    description:
      "List, for each U.S. state and D.C. (or one state you pick), whether a business check, lookup by the state's entity number, the full state record, UCC lien search and search by lender are available, the official source, which fields the state's public records leave out, and whether a state's search is paused or failing right now. Call it before Verify Business, Search UCC Liens or Search Lender Across States to choose a supported state, or to explain a 'not covered' answer. Runs no search and is safe to retry.",
    idempotent: true,
  },
  props: {
    state: clerkfieldProps.state({
      displayName: 'State',
      description: 'Leave empty to get every state.',
      required: false,
      coverageHint: false,
    }),
  },
  async run(context) {
    const { state } = context.propsValue;
    const response = await clerkfieldApi.get<unknown>({
      apiKey: context.auth.secret_text,
      path: '/v1/coverage',
      operation: 'coverage',
    });
    const entries = Array.isArray(response.body) ? response.body : [];
    if (!state) {
      return entries;
    }
    return entries.filter((entry) => clerkfieldApi.readString({ source: entry, key: 'state' }) === state);
  },
});
