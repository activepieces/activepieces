import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerAuth } from '../auth';
import { enrichlayerApiCall, parsePageSize, requireExactlyOne } from '../common/client';
import { ENDPOINTS } from '../common/constants';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "emails",
      "label": "Emails"
    },
    {
      "key": "invalid_emails",
      "label": "Invalid Emails"
    }
  ]
};

export const getPersonalEmail = createAction({
  name: 'get_personal_email',
  auth: enrichlayerAuth,
  displayName: 'Look Up Personal Email',
  description:
    'Find personal email addresses from a social media profile (1 credit per email returned)',
  audience: 'both',
  classification: 'READ',
  outputSchema,
  aiMetadata: {
    description:
      "Find a person's personal (non-work) email addresses given one social profile URL (professional-network, Twitter/X, or Facebook — supply exactly one). Read-only and safe to retry. Use when you have a profile link and need personal contact emails; for work emails use Look Up Work Email, and to go from email back to profiles use Reverse Email Lookup.",
    idempotent: true,
  },
  props: {
    profile_url: Property.ShortText({
      displayName: 'Profile URL',
      description:
        'Professional network profile URL. Provide only one of Profile URL, Twitter URL, or Facebook URL.',
      required: false,
    }),
    twitter_profile_url: Property.ShortText({
      displayName: 'Twitter/X Profile URL',
      description:
        'Twitter/X profile URL (e.g., https://x.com/enrichlayer). Provide only one of Profile URL, Twitter URL, or Facebook URL.',
      required: false,
    }),
    facebook_profile_url: Property.ShortText({
      displayName: 'Facebook Profile URL',
      description:
        'Facebook profile URL (e.g., https://www.facebook.com/zuck). Provide only one of Profile URL, Twitter URL, or Facebook URL.',
      required: false,
    }),
    email_validation: Property.StaticDropdown({
      displayName: 'Email Validation',
      description: 'How to validate each email found',
      required: false,
      options: {
        options: [
          { label: 'None (default)', value: 'none' },
          { label: 'Fast (no extra credit)', value: 'fast' },
          {
            label: 'Precise (+1 credit per email)',
            value: 'precise',
          },
        ],
      },
    }),
    page_size: Property.ShortText({
      displayName: 'Page Size',
      description:
        'Maximum emails returned (0 = no limit, default: 0)',
      required: false,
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
    const pageSize = parsePageSize({ value: context.propsValue.page_size, min: 0, max: Number.MAX_SAFE_INTEGER });
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.PERSONAL_EMAIL,
      queryParams: {
        profile_url: context.propsValue.profile_url,
        twitter_profile_url: context.propsValue.twitter_profile_url,
        facebook_profile_url: context.propsValue.facebook_profile_url,
        email_validation: context.propsValue.email_validation,
        page_size: pageSize,
      },
    });
  },
});
