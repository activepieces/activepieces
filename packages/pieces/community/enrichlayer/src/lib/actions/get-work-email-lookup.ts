import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerAuth } from '../auth';
import { enrichlayerApiCall } from '../common/client';
import { ENDPOINTS } from '../common/constants';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "email_queue_count",
      "label": "Email Queue Count",
      "format": "number"
    },
    {
      "key": "notes",
      "label": "Notes"
    }
  ]
};

export const getWorkEmailLookup = createAction({
  name: 'get_work_email_lookup',
  auth: enrichlayerAuth,
  displayName: 'Look Up Work Email',
  description:
    'Queue a work email lookup for a professional network profile (3 credits). The email is not returned in this step: it is delivered later to the Callback URL, or shown in the Work Email Lookup log in the Enrich Layer dashboard. The step output only has the queue count and a note.',
  audience: 'both',
  classification: 'WRITE',
  outputSchema,
  aiMetadata: {
    description:
      "Queue a lookup of a person's work (business) email from their professional-network profile URL (3 credits per call). The email is NOT in this step's output: the output only contains email_queue_count and notes; the result is delivered later to the Callback URL or appears in the Work Email Lookup log in the Enrich Layer dashboard. Each call queues a new lookup, so do not retry to fetch the result. Only set Callback URL to a webhook URL the user explicitly gave you; otherwise leave it empty. For personal emails use Look Up Personal Email, and to go from an email back to profiles use Reverse Email Lookup.",
    idempotent: false,
  },
  props: {
    profile_url: Property.ShortText({
      displayName: 'Profile URL',
      description:
        'Professional network profile URL (e.g., https://sg.linkedin.com/in/williamhgates)',
      required: true,
    }),
    callback_url: Property.ShortText({
      displayName: 'Callback URL',
      description:
        'Webhook URL that receives the work email when the lookup finishes. Without it, find the result in the Work Email Lookup log in the Enrich Layer dashboard.',
      required: false,
    }),
  },
  async run(context) {
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.WORK_EMAIL_LOOKUP,
      queryParams: {
        profile_url: context.propsValue.profile_url,
        callback_url: context.propsValue.callback_url,
      },
    });
  },
});
