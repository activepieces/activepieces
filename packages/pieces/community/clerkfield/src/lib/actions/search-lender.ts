import { createAction, Property } from '@activepieces/pieces-framework';
import { clerkfieldAuth } from '../auth';
import { clerkfieldApi } from '../common/client';
import { clerkfieldProps } from '../common/props';

export const searchLenderAction = createAction({
  auth: clerkfieldAuth,
  name: 'search_lender',
  classification: 'SEARCH',
  displayName: 'Search Lender Across States',
  description: 'Find every UCC lien a lender (secured party) has filed, in all the states that support search by lender at once.',
  audience: 'both',
  aiMetadata: {
    description:
      "Search one lender (secured party) name in every state that supports search by lender at the same time, or only in the states you pick. Returns totals (filings, active, lapsed, terminated, distinct businesses), one row per state, and the filings newest first. A state that failed or timed out comes back with ok: false, so its filings are missing rather than zero. Use it to map a lender's or competitor's filings; to check one business's liens, use Search UCC Liens. Read-only and safe to retry; which states support search by lender is listed by Get Coverage.",
    idempotent: true,
  },
  props: {
    lender_name: Property.ShortText({
      displayName: 'Lender Name',
      description: 'The secured party name as it appears on filings.',
      required: true,
      placeholder: 'e.g. Pearl Capital',
    }),
    states: clerkfieldProps.states({
      displayName: 'Limit to States',
      description: 'Leave empty to search every state that supports search by lender.',
    }),
    include_inactive: clerkfieldProps.includeInactive(),
  },
  async run(context) {
    const { lender_name, states, include_inactive } = context.propsValue;
    const trimmed = (lender_name ?? '').trim();
    if (trimmed.length === 0) {
      throw new Error('Enter the lender name to search.');
    }
    const response = await clerkfieldApi.get<unknown>({
      apiKey: context.auth.secret_text,
      path: '/v1/lender-search',
      operation: 'lender search',
      timeoutMs: clerkfieldApi.longTimeoutMs,
      query: clerkfieldApi.buildQuery({
        secured_party: trimmed,
        states: (states ?? []).join(','),
        include_inactive: include_inactive !== false,
      }),
    });
    return response.body;
  },
});
