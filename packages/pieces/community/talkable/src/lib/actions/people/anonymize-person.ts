import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const anonymizePerson = createAction({
  name: 'anonymize_person',
  classification: 'DESTRUCTIVE',
  auth: talkableAuth,
  displayName: 'Anonymize person',
  description: 'Anonymize person by email',
  audience: 'both',
  aiMetadata: { description: 'Permanently anonymize a Talkable person\'s personal data, identified by email, for privacy/GDPR-style erasure requests. Use only when a customer\'s identifying information must be scrubbed. Destructive and irreversible; repeating leaves the record anonymized (no further effect). The email is required.', idempotent: true },
  props: {
    email: Property.ShortText({
      displayName: 'Person email',
      description: undefined,
      required: true,
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.POST,
      path: ['people', context.propsValue.email, 'anonymize'],
      body: { site_slug: site },
    });
  },
});
