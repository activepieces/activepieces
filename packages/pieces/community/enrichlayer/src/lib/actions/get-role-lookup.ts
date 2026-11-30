import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerAuth } from '../auth';
import { enrichlayerApiCall } from '../common/client';
import { ENDPOINTS } from '../common/constants';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "linkedin_profile_url",
      "label": "Profile URL",
      "format": "url"
    },
    {
      "key": "last_updated",
      "label": "Last Updated",
      "format": "datetime"
    },
    {
      "key": "profile",
      "label": "Profile"
    }
  ]
};

export const getRoleLookup = createAction({
  name: 'get_role_lookup',
  auth: enrichlayerAuth,
  displayName: 'Look Up Role at Company',
  description:
    'Find the person who most closely matches a specified role at a company (3 credits, charged even when no person is found)',
  audience: 'both',
  classification: 'SEARCH',
  outputSchema,
  aiMetadata: {
    description:
      'Find the single person who best matches a given role (e.g. "ceo", "vp of engineering") at a named company. Read-only and safe to retry; credits are charged even when the result is null. Use when you need the one person holding a role; to get many people by job-title keyword use Search Company Employees. Profile enrichment adds a credit.',
    idempotent: true,
  },
  props: {
    company_name: Property.ShortText({
      displayName: 'Company Name',
      description: 'Name of the company (e.g., enrichlayer)',
      required: true,
    }),
    role: Property.ShortText({
      displayName: 'Role',
      description: 'Role to look up (e.g., ceo, cto, vp of engineering)',
      required: true,
    }),
    enrich_profile: Property.StaticDropdown({
      displayName: 'Enrich Profile',
      description:
        'Enrich the result with cached profile data (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Skip (default)', value: 'skip' },
          { label: 'Enrich (+1 credit)', value: 'enrich' },
        ],
      },
    }),
  },
  async run(context) {
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.ROLE_LOOKUP,
      queryParams: {
        company_name: context.propsValue.company_name,
        role: context.propsValue.role,
        enrich_profile: context.propsValue.enrich_profile,
      },
    });
  },
});
