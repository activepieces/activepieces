import { createAction, Property } from '@activepieces/pieces-framework';
import { clerkfieldAuth } from '../auth';
import { clerkfieldApi } from '../common/client';
import { clerkfieldProps } from '../common/props';

export const searchLiensAction = createAction({
  auth: clerkfieldAuth,
  name: 'search_liens',
  classification: 'SEARCH',
  displayName: 'Search UCC Liens',
  description: "List the UCC financing statements filed in one state's filing office against a business, or by a lender, newest first.",
  audience: 'both',
  aiMetadata: {
    description:
      "Search one state's UCC filing office for financing statements filed against a business (debtor) or by a lender (secured party), newest first. Returns a summary (active, lapsed and terminated counts and the lenders on active filings) and every filing with its file number, filing and lapse dates, status, debtors, secured parties, collateral and later amendments. Use it to check a business for existing liens or stacking before lending; to find one lender's filings in every state at once, use Search Lender Across States. Filings carry no amounts. Read-only and safe to retry; coverage and search by lender vary by state (see Get Coverage).",
    idempotent: true,
  },
  props: {
    state: clerkfieldProps.state({
      displayName: 'State',
      description: 'The state whose UCC filing office to search, usually the state where the business is organized.',
      required: true,
    }),
    search_by: Property.StaticDropdown({
      displayName: 'Search By',
      description: 'Search filings against a business, or every filing a lender has made in the state.',
      required: true,
      defaultValue: 'debtor',
      options: {
        disabled: false,
        options: [
          { label: 'Business (Debtor)', value: 'debtor' },
          { label: 'Lender (Secured Party)', value: 'secured_party' },
        ],
      },
    }),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'The business name (when searching by business) or the lender name (when searching by lender).',
      required: true,
      placeholder: 'e.g. DIY Automotive LLC',
    }),
    include_inactive: clerkfieldProps.includeInactive(),
    widen: Property.Checkbox({
      displayName: 'Widen When Nothing Matches',
      description: 'When a business name matches nothing, search once more under a shorter form of it and return those filings as `near` (with `widenedTo`).',
      required: false,
      defaultValue: true,
      advanced: true,
    }),
  },
  async run(context) {
    const { state, search_by, name, include_inactive, widen } = context.propsValue;
    const trimmed = (name ?? '').trim();
    if (trimmed.length === 0) {
      throw new Error('Enter the business or lender name to search.');
    }
    if (search_by !== 'debtor' && search_by !== 'secured_party') {
      throw new Error(`Search By must be "debtor" or "secured_party". You entered "${search_by}".`);
    }
    return clerkfieldApi.search<unknown>({
      apiKey: context.auth.secret_text,
      path: '/v1/liens',
      operation: 'lien search',
      query: clerkfieldApi.buildQuery({
        state,
        [search_by]: trimmed,
        include_inactive: include_inactive !== false,
        widen: search_by === 'debtor' ? widen !== false : undefined,
      }),
    });
  },
});
