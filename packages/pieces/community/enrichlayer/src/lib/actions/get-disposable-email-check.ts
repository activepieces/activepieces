import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerAuth } from '../auth';
import { enrichlayerApiCall } from '../common/client';
import { ENDPOINTS } from '../common/constants';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "is_disposable_email",
      "label": "Is Disposable",
      "format": "boolean"
    },
    {
      "key": "is_free_email",
      "label": "Is Free Email",
      "format": "boolean"
    }
  ]
};

export const getDisposableEmailCheck = createAction({
  name: 'get_disposable_email_check',
  auth: enrichlayerAuth,
  displayName: 'Check Disposable Email',
  description:
    'Check if an email address belongs to a disposable email service (0 credits)',
  audience: 'both',
  classification: 'READ',
  outputSchema,
  aiMetadata: {
    description:
      'Check whether an email address belongs to a disposable/temporary email provider. Read-only, free, and safe to retry. Use to validate or filter sign-up and lead emails before further enrichment; this only flags disposability and does not return profile data.',
    idempotent: true,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Email Address',
      description:
        'Email address to check (e.g., johndoe@enrichlayer.com)',
      required: true,
    }),
  },
  async run(context) {
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.DISPOSABLE_EMAIL,
      queryParams: {
        email: context.propsValue.email,
      },
    });
  },
});
