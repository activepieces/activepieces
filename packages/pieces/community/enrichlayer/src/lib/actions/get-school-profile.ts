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
      "label": "Size Range [min, max]"
    },
    {
      "key": "company_size_on_linkedin",
      "label": "Members on Network",
      "format": "number"
    },
    {
      "key": "founded_year",
      "label": "Founded Year",
      "format": "number"
    },
    {
      "key": "profile_pic_url",
      "label": "Logo",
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
      "key": "company_type",
      "label": "Type"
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
      "key": "background_cover_image_url",
      "label": "Background Image",
      "format": "image"
    },
    {
      "key": "search_id",
      "label": "Search ID"
    },
    {
      "key": "similar_companies",
      "label": "Similar Schools"
    },
    {
      "key": "affiliated_companies",
      "label": "Affiliated Organizations"
    },
    {
      "key": "updates",
      "label": "Recent Updates"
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
    }
  ]
};

export const getSchoolProfile = createAction({
  name: 'get_school_profile',
  auth: enrichlayerAuth,
  displayName: 'Get School Profile',
  description:
    'Get structured data of a School Profile from a professional network URL (1 credit)',
  audience: 'both',
  classification: 'READ',
  outputSchema,
  aiMetadata: {
    description:
      'Enrich a single school or university into structured profile data given its professional-network school URL. Pick this when you already have the school URL and need its details; read-only and idempotent. Use Live Fetch to force a fresh fetch instead of cached data at a higher credit cost.',
    idempotent: true,
  },
  props: {
    url: Property.ShortText({
      displayName: 'School URL',
      description:
        'Professional network school URL to enrich (e.g., https://www.linkedin.com/school/national-university-of-singapore)',
      required: true,
    }),
    use_cache: Property.StaticDropdown({
      displayName: 'Cache Strategy',
      description: "Leave empty to use Enrich Layer's default cache behaviour.",
      required: false,
      options: {
        options: [
          { label: 'If Present', value: 'if-present' },
          { label: 'If Recent (+1 credit)', value: 'if-recent' },
        ],
      },
    }),
    live_fetch: Property.StaticDropdown({
      displayName: 'Live Fetch',
      description: 'Force a fresh profile fetch (+9 credits)',
      required: false,
      options: {
        options: [
          { label: 'Default', value: 'default' },
          { label: 'Force (+9 credits)', value: 'force' },
        ],
      },
    }),
  },
  async run(context) {
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.SCHOOL_PROFILE,
      queryParams: {
        url: context.propsValue.url,
        use_cache: context.propsValue.use_cache,
        live_fetch: context.propsValue.live_fetch,
      },
    });
  },
});
