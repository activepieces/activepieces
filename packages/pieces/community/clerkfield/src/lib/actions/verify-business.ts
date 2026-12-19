import { createAction, Property } from '@activepieces/pieces-framework';
import { clerkfieldAuth } from '../auth';
import { clerkfieldApi } from '../common/client';
import { clerkfieldProps } from '../common/props';

export const verifyBusinessAction = createAction({
  auth: clerkfieldAuth,
  name: 'verify_business',
  classification: 'SEARCH',
  displayName: 'Verify Business',
  description: 'Check a U.S. business against the official registry of the state it was formed in and get a Pass, Review or Fail verdict.',
  audience: 'both',
  aiMetadata: {
    description:
      "Look up one U.S. business in the Secretary of State registry of the state where it was formed and get a verdict (pass, review or fail) with flags explaining it (name match, active or inactive status, months in business, owner listed), plus the state's record: legal name, entity ID, status, formation date, addresses, registered agent and officers, with the source and date of the data. Use it for KYB and onboarding checks; use Search UCC Liens for the business's lien filings. Read-only and safe to retry; a live state search can take a few minutes, and coverage varies by state (see Get Coverage).",
    idempotent: true,
  },
  props: {
    business_name: Property.ShortText({
      displayName: 'Business Name',
      description: 'The business name as the applicant gave it. Required unless you give an Entity Number.',
      required: false,
      placeholder: 'e.g. DIY Automotive LLC',
    }),
    state: clerkfieldProps.state({
      displayName: 'State of Formation',
      description: 'The state where the business was formed (not necessarily where it operates).',
      required: true,
    }),
    owner: Property.ShortText({
      displayName: 'Owner Name',
      description: "The applicant's name, checked against the officers the state lists. This is not identity verification.",
      required: false,
      placeholder: 'e.g. Eric Vonfricken',
    }),
    min_months: Property.Number({
      displayName: 'Minimum Months in Business',
      description: 'Flag businesses formed more recently than this many months ago.',
      required: false,
      defaultValue: 6,
    }),
    entity_id: Property.ShortText({
      displayName: 'Entity Number',
      description:
        "The state's own entity number, to check one exact company instead of searching by name. Works in the states where Get Coverage shows id_lookup_available; keep leading zeros and suffixes.",
      required: false,
      advanced: true,
    }),
    include_liens: Property.Checkbox({
      displayName: 'Also Search UCC Liens',
      description: "Add the company's UCC filings to the answer as `liens`, searched under the legal name the state returned. If the lien search can't run in that state, the business check still returns.",
      required: false,
      defaultValue: false,
      advanced: true,
    }),
    include_ofac: Property.Checkbox({
      displayName: 'Also Screen OFAC Sanctions Lists',
      description: "Add `ofac`: the legal name, the owner and the officers screened against OFAC's sanctions lists.",
      required: false,
      defaultValue: false,
      advanced: true,
    }),
  },
  async run(context) {
    const { business_name, state, owner, min_months, entity_id, include_liens, include_ofac } = context.propsValue;
    const name = (business_name ?? '').trim();
    const id = (entity_id ?? '').trim();
    if (name.length === 0 && id.length === 0) {
      throw new Error('Enter a Business Name, or an Entity Number under advanced settings.');
    }
    if (min_months !== null && min_months !== undefined && (!Number.isInteger(min_months) || min_months < 0)) {
      throw new Error(`Minimum Months in Business must be a whole number of 0 or more. You entered ${min_months}.`);
    }
    const include = [include_liens ? 'liens' : undefined, include_ofac ? 'ofac' : undefined].filter((value): value is string => value !== undefined);
    return clerkfieldApi.search<unknown>({
      apiKey: context.auth.secret_text,
      path: '/v1/business-check',
      operation: 'business check',
      query: clerkfieldApi.buildQuery({
        name: id.length > 0 ? undefined : name,
        id,
        state,
        owner,
        min_months,
        include: include.join(','),
      }),
    });
  },
});
