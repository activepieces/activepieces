import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerAuth } from '../auth';
import { enrichlayerApiCall } from '../common/client';
import { ENDPOINTS } from '../common/constants';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "linkedin_internal_id",
      "label": "Internal ID"
    },
    {
      "key": "name",
      "label": "Name"
    },
    {
      "key": "description",
      "label": "Description"
    },
    {
      "key": "website",
      "label": "Website",
      "format": "url"
    },
    {
      "key": "industry",
      "label": "Industry"
    },
    {
      "key": "company_size",
      "label": "Company Size Range [min, max]"
    },
    {
      "key": "company_size_on_linkedin",
      "label": "Employees on Network",
      "format": "number"
    },
    {
      "key": "company_type",
      "label": "Company Type"
    },
    {
      "key": "founded_year",
      "label": "Founded Year",
      "format": "number"
    },
    {
      "key": "tagline",
      "label": "Tagline"
    },
    {
      "key": "universal_name_id",
      "label": "Universal Name"
    },
    {
      "key": "profile_pic_url",
      "label": "Logo",
      "format": "image"
    },
    {
      "key": "background_cover_image_url",
      "label": "Background Image",
      "format": "image"
    },
    {
      "key": "follower_count",
      "label": "Follower Count",
      "format": "number"
    },
    {
      "key": "specialities",
      "label": "Specialities"
    },
    {
      "key": "hq",
      "label": "Headquarters",
      "children": [
        {
          "key": "country",
          "label": "Country"
        },
        {
          "key": "city",
          "label": "City"
        },
        {
          "key": "postal_code",
          "label": "Postal Code"
        },
        {
          "key": "line_1",
          "label": "Address Line 1"
        },
        {
          "key": "state",
          "label": "State"
        },
        {
          "key": "is_hq",
          "label": "Is Headquarters",
          "format": "boolean"
        }
      ]
    },
    {
      "key": "locations",
      "label": "Locations",
      "labelKey": "city",
      "listItems": [
        {
          "key": "country",
          "label": "Country"
        },
        {
          "key": "city",
          "label": "City"
        },
        {
          "key": "postal_code",
          "label": "Postal Code"
        },
        {
          "key": "line_1",
          "label": "Address Line 1"
        },
        {
          "key": "state",
          "label": "State"
        },
        {
          "key": "is_hq",
          "label": "Is Headquarters",
          "format": "boolean"
        }
      ]
    },
    {
      "key": "similar_companies",
      "label": "Similar Companies"
    },
    {
      "key": "affiliated_companies",
      "label": "Affiliated Companies"
    },
    {
      "key": "categories",
      "label": "Categories"
    },
    {
      "key": "funding_data",
      "label": "Funding Rounds"
    },
    {
      "key": "exit_data",
      "label": "Exits"
    },
    {
      "key": "acquisitions",
      "label": "Acquisitions"
    },
    {
      "key": "extra",
      "label": "Extra Data"
    },
    {
      "key": "search_id",
      "label": "Search ID"
    },
    {
      "key": "customer_list",
      "label": "Customer List"
    },
    {
      "key": "meta",
      "label": "Metadata",
      "children": [
        {
          "key": "last_updated",
          "label": "Last Updated",
          "format": "datetime"
        },
        {
          "key": "thin_profile",
          "label": "Thin Profile",
          "format": "boolean"
        }
      ]
    },
    {
      "key": "updates",
      "label": "Recent Updates"
    }
  ]
};

export const getCompanyProfile = createAction({
  name: 'get_company_profile',
  auth: enrichlayerAuth,
  displayName: 'Get Company Profile',
  description:
    'Get structured data of a Company Profile from a professional network URL (1 credit)',
  audience: 'both',
  classification: 'READ',
  outputSchema,
  aiMetadata: {
    description:
      "Retrieve a full structured company profile from a known professional-network company URL; read-only and safe to retry. Use this when you already have the company's profile URL. If you only have a name or domain, call Look Up Company first to resolve the URL. Optional add-ons (funding, acquisitions, categories, extra Crunchbase data) cost extra credits.",
    idempotent: true,
  },
  props: {
    url: Property.ShortText({
      displayName: 'Company URL',
      description:
        'Professional network company URL to enrich (e.g., https://www.linkedin.com/company/google/)',
      required: true,
    }),
    categories: Property.StaticDropdown({
      displayName: 'Include Categories',
      description: 'Append category data for this company (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Exclude (default)', value: 'exclude' },
          { label: 'Include (+1 credit)', value: 'include' },
        ],
      },
    }),
    funding_data: Property.StaticDropdown({
      displayName: 'Include Funding Data',
      description: 'Return a list of funding rounds (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Exclude (default)', value: 'exclude' },
          { label: 'Include (+1 credit)', value: 'include' },
        ],
      },
    }),
    exit_data: Property.StaticDropdown({
      displayName: 'Include Exit Data',
      description: 'Return investment portfolio exits (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Exclude (default)', value: 'exclude' },
          { label: 'Include (+1 credit)', value: 'include' },
        ],
      },
    }),
    acquisitions: Property.StaticDropdown({
      displayName: 'Include Acquisitions',
      description: 'Return enriched acquisition data (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Exclude (default)', value: 'exclude' },
          { label: 'Include (+1 credit)', value: 'include' },
        ],
      },
    }),
    extra: Property.StaticDropdown({
      displayName: 'Include Extra Data',
      description:
        'Enrich with Crunchbase ranking, contact info, social accounts, funding details, IPO status (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Exclude (default)', value: 'exclude' },
          { label: 'Include (+1 credit)', value: 'include' },
        ],
      },
    }),
    use_cache: Property.StaticDropdown({
      displayName: 'Cache Strategy',
      description:
        'Control how cached data is used. When left empty, Enrich Layer uses its default (If Recent).',
      required: false,
      options: {
        options: [
          { label: 'If Present', value: 'if-present' },
          { label: 'If Recent (+1 credit)', value: 'if-recent' },
        ],
      },
    }),
    fallback_to_cache: Property.StaticDropdown({
      displayName: 'Fallback to Cache',
      description: 'Fallback behavior if fetching a fresh profile fails',
      required: false,
      options: {
        options: [
          { label: 'On Error (default)', value: 'on-error' },
          { label: 'Never', value: 'never' },
        ],
      },
    }),
  },
  async run(context) {
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.COMPANY_PROFILE,
      queryParams: {
        url: context.propsValue.url,
        categories: context.propsValue.categories,
        funding_data: context.propsValue.funding_data,
        exit_data: context.propsValue.exit_data,
        acquisitions: context.propsValue.acquisitions,
        extra: context.propsValue.extra,
        use_cache: context.propsValue.use_cache,
        fallback_to_cache: context.propsValue.fallback_to_cache,
      },
    });
  },
});
