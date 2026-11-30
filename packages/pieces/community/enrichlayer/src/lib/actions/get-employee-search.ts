import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerAuth } from '../auth';
import { enrichlayerApiCall, parsePageSize } from '../common/client';
import { ENDPOINTS } from '../common/constants';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "employees",
      "label": "Employees",
      "labelKey": "profile_url",
      "listItems": [
        {
          "key": "profile_url",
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
    },
    {
      "key": "next_page",
      "label": "Next Page URL",
      "format": "url"
    },
    {
      "key": "enriched_employee_count",
      "label": "Enriched Employee Count",
      "format": "number"
    }
  ]
};

export const getEmployeeSearch = createAction({
  name: 'get_employee_search',
  auth: enrichlayerAuth,
  displayName: 'Search Company Employees',
  description:
    'Search employees of a company by job title using boolean or regex keywords (10 credits base + 3 per match)',
  audience: 'both',
  classification: 'SEARCH',
  outputSchema,
  aiMetadata: {
    description:
      'Find employees of a company whose job title matches a boolean (or legacy regex) keyword, given the company URL. Read-only and safe to retry. Use this when you need people in specific roles (e.g. "ceo OR cto"); to list all employees without a title filter use List Company Employees. Carries a base cost plus per-match credits, and country filtering or profile enrichment add more.',
    idempotent: true,
  },
  props: {
    company_profile_url: Property.ShortText({
      displayName: 'Company Profile URL',
      description:
        'Professional network company URL (e.g., https://www.linkedin.com/company/microsoft/)',
      required: true,
    }),
    keyword_boolean: Property.ShortText({
      displayName: 'Keyword (Boolean)',
      description:
        'Job title keyword in boolean search syntax (e.g., "ceo OR cto"). Max 255 characters. Takes precedence over regex.',
      required: true,
    }),
    keyword_regex: Property.ShortText({
      displayName: 'Keyword (Regex, Deprecated)',
      description:
        'Job title keyword in regex format (e.g., ceo|cto). Prefer Boolean keyword instead.',
      required: false,
    }),
    page_size: Property.ShortText({
      displayName: 'Page Size',
      description:
        'Maximum results per call (1-9999, default: 10; at most 10 when Enrich Profiles is Enrich)',
      required: false,
    }),
    country: Property.ShortText({
      displayName: 'Country',
      description:
        'Filter by country (ISO 3166-1 alpha-2, e.g., us). +3 credits per result.',
      required: false,
    }),
    enrich_profiles: Property.StaticDropdown({
      displayName: 'Enrich Profiles',
      description: 'Return full profiles instead of just URLs (+1 credit each)',
      required: false,
      options: {
        options: [
          { label: 'Skip (default)', value: 'skip' },
          { label: 'Enrich (+1 credit each)', value: 'enrich' },
        ],
      },
    }),
    resolve_numeric_id: Property.StaticDropdown({
      displayName: 'Resolve Numeric ID',
      description:
        'Enable support for company URLs with numerical IDs (+2 credits)',
      required: false,
      options: {
        options: [
          { label: 'False (default)', value: 'false' },
          { label: 'True (+2 credits)', value: 'true' },
        ],
      },
    }),
  },
  async run(context) {
    const pageSize = parsePageSize({ value: context.propsValue.page_size, min: 1, max: 9999, enrichProfiles: context.propsValue.enrich_profiles });
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.EMPLOYEE_SEARCH,
      queryParams: {
        company_profile_url: context.propsValue.company_profile_url,
        keyword_boolean: context.propsValue.keyword_boolean,
        keyword_regex: context.propsValue.keyword_regex,
        page_size: pageSize,
        country: context.propsValue.country,
        enrich_profiles: context.propsValue.enrich_profiles,
        resolve_numeric_id: context.propsValue.resolve_numeric_id,
      },
    });
  },
});
