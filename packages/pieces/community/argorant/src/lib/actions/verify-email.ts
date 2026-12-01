import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { argorantAuth } from '../auth';
import { argorantRequest } from '../common/client';

export const verifyEmailAction = createAction({
  auth: argorantAuth,
  name: 'verify_email',
  displayName: 'Verify Email',
  description: 'Check whether one email address can receive mail.',
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
  },
  async run(context) {
    return argorantRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/verifications/single',
      body: { email: context.propsValue.email.trim() },
    });
  },
});
