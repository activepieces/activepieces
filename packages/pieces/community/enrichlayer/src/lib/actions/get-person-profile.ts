import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerAuth } from '../auth';
import { enrichlayerApiCall, requireExactlyOne } from '../common/client';
import { ENDPOINTS } from '../common/constants';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "public_identifier",
      "label": "Public Identifier"
    },
    {
      "key": "full_name",
      "label": "Full Name"
    },
    {
      "key": "first_name",
      "label": "First Name"
    },
    {
      "key": "last_name",
      "label": "Last Name"
    },
    {
      "key": "headline",
      "label": "Headline"
    },
    {
      "key": "occupation",
      "label": "Occupation"
    },
    {
      "key": "summary",
      "label": "Summary"
    },
    {
      "key": "country",
      "label": "Country Code"
    },
    {
      "key": "country_full_name",
      "label": "Country"
    },
    {
      "key": "city",
      "label": "City"
    },
    {
      "key": "state",
      "label": "State"
    },
    {
      "key": "profile_pic_url",
      "label": "Profile Picture",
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
      "key": "connections",
      "label": "Connections",
      "format": "number"
    },
    {
      "key": "experiences",
      "label": "Experiences",
      "labelKey": "company",
      "listItems": [
        {
          "key": "company",
          "label": "Company"
        },
        {
          "key": "title",
          "label": "Title"
        },
        {
          "key": "description",
          "label": "Description"
        },
        {
          "key": "location",
          "label": "Location"
        },
        {
          "key": "company_linkedin_profile_url",
          "label": "Company Profile URL",
          "format": "url"
        },
        {
          "key": "logo_url",
          "label": "Company Logo",
          "format": "image"
        },
        {
          "key": "starts_at",
          "label": "Starts At",
          "children": [
            {
              "key": "day",
              "label": "Day",
              "format": "number"
            },
            {
              "key": "month",
              "label": "Month",
              "format": "number"
            },
            {
              "key": "year",
              "label": "Year",
              "format": "number"
            }
          ]
        },
        {
          "key": "ends_at",
          "label": "Ends At",
          "children": [
            {
              "key": "day",
              "label": "Day",
              "format": "number"
            },
            {
              "key": "month",
              "label": "Month",
              "format": "number"
            },
            {
              "key": "year",
              "label": "Year",
              "format": "number"
            }
          ]
        },
        {
          "key": "company_facebook_profile_url",
          "label": "Company Facebook URL",
          "format": "url"
        }
      ]
    },
    {
      "key": "education",
      "label": "Education",
      "labelKey": "school",
      "listItems": [
        {
          "key": "school",
          "label": "School"
        },
        {
          "key": "degree_name",
          "label": "Degree"
        },
        {
          "key": "field_of_study",
          "label": "Field of Study"
        },
        {
          "key": "school_linkedin_profile_url",
          "label": "School Profile URL",
          "format": "url"
        },
        {
          "key": "starts_at",
          "label": "Starts At",
          "children": [
            {
              "key": "day",
              "label": "Day",
              "format": "number"
            },
            {
              "key": "month",
              "label": "Month",
              "format": "number"
            },
            {
              "key": "year",
              "label": "Year",
              "format": "number"
            }
          ]
        },
        {
          "key": "ends_at",
          "label": "Ends At",
          "children": [
            {
              "key": "day",
              "label": "Day",
              "format": "number"
            },
            {
              "key": "month",
              "label": "Month",
              "format": "number"
            },
            {
              "key": "year",
              "label": "Year",
              "format": "number"
            }
          ]
        },
        {
          "key": "description",
          "label": "Description"
        },
        {
          "key": "grade",
          "label": "Grade"
        },
        {
          "key": "activities_and_societies",
          "label": "Activities and Societies"
        },
        {
          "key": "logo_url",
          "label": "School Logo",
          "format": "image"
        },
        {
          "key": "school_facebook_profile_url",
          "label": "School Facebook URL",
          "format": "url"
        }
      ]
    },
    {
      "key": "languages",
      "label": "Languages"
    },
    {
      "key": "skills",
      "label": "Skills"
    },
    {
      "key": "certifications",
      "label": "Certifications"
    },
    {
      "key": "personal_emails",
      "label": "Personal Emails"
    },
    {
      "key": "personal_numbers",
      "label": "Personal Numbers"
    },
    {
      "key": "extra",
      "label": "Extra Data",
      "children": [
        {
          "key": "github_profile_id",
          "label": "GitHub Profile ID"
        },
        {
          "key": "facebook_profile_id",
          "label": "Facebook Profile ID"
        },
        {
          "key": "twitter_profile_id",
          "label": "Twitter Profile ID"
        },
        {
          "key": "website",
          "label": "Website",
          "format": "url"
        }
      ]
    },
    {
      "key": "location_str",
      "label": "Location"
    },
    {
      "key": "industry",
      "label": "Industry"
    },
    {
      "key": "gender",
      "label": "Gender"
    },
    {
      "key": "birth_date",
      "label": "Birth Date",
      "children": [
        {
          "key": "day",
          "label": "Day",
          "format": "number"
        },
        {
          "key": "month",
          "label": "Month",
          "format": "number"
        },
        {
          "key": "year",
          "label": "Year",
          "format": "number"
        }
      ]
    },
    {
      "key": "interests",
      "label": "Interests"
    },
    {
      "key": "inferred_salary",
      "label": "Inferred Salary"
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
      "key": "accomplishment_organisations",
      "label": "Organisations"
    },
    {
      "key": "accomplishment_publications",
      "label": "Publications"
    },
    {
      "key": "accomplishment_honors_awards",
      "label": "Honors and Awards"
    },
    {
      "key": "accomplishment_patents",
      "label": "Patents"
    },
    {
      "key": "accomplishment_courses",
      "label": "Courses"
    },
    {
      "key": "accomplishment_projects",
      "label": "Projects"
    },
    {
      "key": "accomplishment_test_scores",
      "label": "Test Scores"
    },
    {
      "key": "languages_and_proficiencies",
      "label": "Languages and Proficiencies"
    },
    {
      "key": "volunteer_work",
      "label": "Volunteer Work"
    },
    {
      "key": "recommendations",
      "label": "Recommendations"
    },
    {
      "key": "activities",
      "label": "Activities"
    },
    {
      "key": "articles",
      "label": "Articles"
    },
    {
      "key": "groups",
      "label": "Groups"
    },
    {
      "key": "people_also_viewed",
      "label": "People Also Viewed"
    },
    {
      "key": "similarly_named_profiles",
      "label": "Similarly Named Profiles"
    }
  ]
};

export const getPersonProfile = createAction({
  name: 'get_person_profile',
  auth: enrichlayerAuth,
  displayName: 'Get Person Profile',
  description:
    'Get structured data of a Person Profile from a professional network URL (1 credit)',
  audience: 'both',
  classification: 'READ',
  outputSchema,
  aiMetadata: {
    description:
      "Retrieve a full structured person profile from a known professional-network, Twitter/X, or Facebook URL (supply exactly one); read-only and safe to retry. Use when you already have the profile URL. If you only have a name and company, call Look Up Person first to resolve the URL. Optional enrichments (contact numbers, personal emails, social IDs, Live Fetch) add credits.",
    idempotent: true,
  },
  props: {
    profile_url: Property.ShortText({
      displayName: 'Profile URL',
      description:
        'Professional network profile URL (e.g., https://linkedin.com/in/johnrmarty/). Provide only one of Profile URL, Twitter URL, or Facebook URL.',
      required: false,
    }),
    twitter_profile_url: Property.ShortText({
      displayName: 'Twitter/X Profile URL',
      description:
        'Twitter/X profile URL (e.g., https://x.com/johnrmarty/). Provide only one of Profile URL, Twitter URL, or Facebook URL.',
      required: false,
    }),
    facebook_profile_url: Property.ShortText({
      displayName: 'Facebook Profile URL',
      description:
        'Facebook profile URL (e.g., https://facebook.com/johnrmarty/). Provide only one of Profile URL, Twitter URL, or Facebook URL.',
      required: false,
    }),
    extra: Property.StaticDropdown({
      displayName: 'Include Extra Data',
      description:
        'Enrich with gender, birth date, industry, and interests (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Exclude', value: 'exclude' },
          { label: 'Include (+1 credit)', value: 'include' },
        ],
      },
    }),
    github_profile_id: Property.StaticDropdown({
      displayName: 'Include GitHub Profile ID',
      description: 'Enrich with GitHub ID (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Exclude', value: 'exclude' },
          { label: 'Include (+1 credit)', value: 'include' },
        ],
      },
    }),
    facebook_profile_id: Property.StaticDropdown({
      displayName: 'Include Facebook Profile ID',
      description: 'Enrich with Facebook ID (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Exclude', value: 'exclude' },
          { label: 'Include (+1 credit)', value: 'include' },
        ],
      },
    }),
    twitter_profile_id: Property.StaticDropdown({
      displayName: 'Include Twitter Profile ID',
      description: 'Enrich with Twitter ID (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Exclude', value: 'exclude' },
          { label: 'Include (+1 credit)', value: 'include' },
        ],
      },
    }),
    personal_contact_number: Property.StaticDropdown({
      displayName: 'Include Personal Contact Numbers',
      description: 'Enrich with personal numbers (+1 credit per number)',
      required: false,
      options: {
        options: [
          { label: 'Exclude', value: 'exclude' },
          { label: 'Include (+1 credit per number)', value: 'include' },
        ],
      },
    }),
    personal_email: Property.StaticDropdown({
      displayName: 'Include Personal Emails',
      description: 'Enrich with personal emails (+1 credit per email)',
      required: false,
      options: {
        options: [
          { label: 'Exclude', value: 'exclude' },
          { label: 'Include (+1 credit per email)', value: 'include' },
        ],
      },
    }),
    skills: Property.StaticDropdown({
      displayName: 'Include Skills',
      description: 'Include skills data (no extra credit)',
      required: false,
      options: {
        options: [
          { label: 'Exclude', value: 'exclude' },
          { label: 'Include (no extra credit)', value: 'include' },
        ],
      },
    }),
    inferred_salary: Property.StaticDropdown({
      displayName: 'Include Inferred Salary (Deprecated)',
      description: 'Include inferred salary range (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Exclude', value: 'exclude' },
          { label: 'Include (+1 credit)', value: 'include' },
        ],
      },
    }),
    use_cache: Property.StaticDropdown({
      displayName: 'Cache Strategy',
      description:
        "Leave empty to use Enrich Layer's default cache behaviour.",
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
          { label: 'On Error', value: 'on-error' },
          { label: 'Never', value: 'never' },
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
    requireExactlyOne({
      values: [
        context.propsValue.profile_url,
        context.propsValue.twitter_profile_url,
        context.propsValue.facebook_profile_url,
      ],
      message:
        'Provide exactly one of Profile URL, Twitter/X Profile URL, or Facebook Profile URL.',
    });
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.PERSON_PROFILE,
      queryParams: {
        profile_url: context.propsValue.profile_url,
        twitter_profile_url: context.propsValue.twitter_profile_url,
        facebook_profile_url: context.propsValue.facebook_profile_url,
        extra: context.propsValue.extra,
        github_profile_id: context.propsValue.github_profile_id,
        facebook_profile_id: context.propsValue.facebook_profile_id,
        twitter_profile_id: context.propsValue.twitter_profile_id,
        personal_contact_number: context.propsValue.personal_contact_number,
        personal_email: context.propsValue.personal_email,
        skills: context.propsValue.skills,
        inferred_salary: context.propsValue.inferred_salary,
        use_cache: context.propsValue.use_cache,
        fallback_to_cache: context.propsValue.fallback_to_cache,
        live_fetch: context.propsValue.live_fetch,
      },
    });
  },
});
