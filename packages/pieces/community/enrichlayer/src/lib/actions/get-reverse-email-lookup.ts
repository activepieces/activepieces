import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerAuth } from '../auth';
import { enrichlayerApiCall } from '../common/client';
import { ENDPOINTS } from '../common/constants';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "url",
      "label": "Profile URL",
      "format": "url"
    },
    {
      "key": "twitter_profile_url",
      "label": "Twitter Profile URL",
      "format": "url"
    },
    {
      "key": "facebook_profile_url",
      "label": "Facebook Profile URL",
      "format": "url"
    },
    {
      "key": "similarity_score",
      "label": "Similarity Score",
      "format": "number"
    },
    {
      "key": "backwards_compatibility_notes",
      "label": "Compatibility Notes"
    },
    {
      "key": "last_updated",
      "label": "Last Updated",
      "format": "datetime"
    },
    {
      "key": "profile",
      "label": "Profile"
    },
    {
      "key": "linkedin_profile_url",
      "label": "Profile URL (new name)",
      "format": "url"
    }
  ]
};

export const getReverseEmailLookup = createAction({
  name: 'get_reverse_email_lookup',
  auth: enrichlayerAuth,
  displayName: 'Reverse Email Lookup',
  description:
    'Find social media profiles from an email address. Works with both personal and work emails (3 credits)',
  audience: 'both',
  classification: 'SEARCH',
  outputSchema,
  aiMetadata: {
    description:
      "Find social/professional-network profiles associated with an email address (personal or work). Read-only and safe to retry. Use to go from a known email back to a person's profiles; the reverse direction (profile to emails) is Look Up Personal Email or Look Up Work Email. Superficial lookup depth charges no credits when there are no results; Deep charges regardless.",
    idempotent: true,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Email Address',
      description:
        'Email address to look up (e.g., johndoe@enrichlayer.com)',
      required: true,
    }),
    lookup_depth: Property.StaticDropdown({
      displayName: 'Lookup Depth',
      description:
        'Superficial: no credits if no results. Deep: credits used regardless.',
      required: false,
      options: {
        options: [
          { label: 'Deep (default)', value: 'deep' },
          {
            label: 'Superficial (no credits if no results)',
            value: 'superficial',
          },
        ],
      },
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
      path: ENDPOINTS.REVERSE_EMAIL_LOOKUP,
      queryParams: {
        email: context.propsValue.email,
        lookup_depth: context.propsValue.lookup_depth,
        enrich_profile: context.propsValue.enrich_profile,
      },
    });
  },
});
