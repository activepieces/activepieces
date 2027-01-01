import { createAction, Property } from '@activepieces/pieces-framework';
import { authkeyAuth } from '../auth';
import { authkeyClient } from '../common/client';
import { authkeyInput } from '../common/input';
import { authkeyTemplateProps } from '../common/template-props';
import { authkeyTemplates } from '../common/templates';

export const sendEmailAction = createAction({
  auth: authkeyAuth,
  name: 'send_email',
  classification: 'WRITE',
  displayName: 'Send Email',
  description: 'Send an email template saved in your Authkey account.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send a saved Authkey email template (MID) to one address, filling its variables. Use Trigger Event instead to reach the same person on email and phone together. Each call sends a new email, so retries duplicate.',
    idempotent: false,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Recipient Email',
      description: 'The email address to send to.',
      required: true,
    }),
    mid: authkeyTemplateProps.dropdown({
      channel: 'email',
      displayName: 'Email Template',
      description: 'Email templates saved in your Authkey account.',
      required: true,
    }),
    variables: authkeyTemplateProps.details({ channel: 'email', refresher: 'mid', displayName: 'Template Details' }),
  },
  async run({ auth, propsValue }) {
    return authkeyClient.get({
      apiKey: auth.secret_text,
      query: {
        ...authkeyInput.variables({ value: authkeyTemplates.collectVariables({ fields: propsValue.variables }) }),
        email: authkeyInput.email({ value: propsValue.email, required: true }),
        mid: authkeyInput.required({ value: propsValue.mid, label: 'Email Template' }),
      },
    });
  },
});
