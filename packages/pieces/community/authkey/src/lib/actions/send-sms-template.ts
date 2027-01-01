import { createAction } from '@activepieces/pieces-framework';
import { authkeyAuth } from '../auth';
import { authkeyClient } from '../common/client';
import { authkeyInput } from '../common/input';
import { authkeyProps } from '../common/props';
import { authkeyTemplateProps } from '../common/template-props';
import { authkeyTemplates } from '../common/templates';

export const sendSmsTemplateAction = createAction({
  auth: authkeyAuth,
  name: 'send_sms_template',
  classification: 'WRITE',
  displayName: 'Send SMS Using Template',
  description: 'Send an SMS template saved in your Authkey account, filling in its variables.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send a saved Authkey SMS template (SID) to one phone number, filling the template variables. Prefer this over Send SMS when the sender, DLT IDs and wording are already set up in Authkey. Each call sends a new, billed message, so retries duplicate.',
    idempotent: false,
  },
  props: {
    country_code: authkeyProps.countryCode({ required: true }),
    mobile: authkeyProps.mobile({ required: true }),
    sid: authkeyTemplateProps.dropdown({
      channel: 'sms',
      displayName: 'SMS Template',
      description: 'SMS templates saved in your Authkey account.',
      required: true,
    }),
    variables: authkeyTemplateProps.details({ channel: 'sms', refresher: 'sid', displayName: 'Template Details' }),
  },
  async run({ auth, propsValue }) {
    return authkeyClient.get({
      apiKey: auth.secret_text,
      query: {
        ...authkeyInput.variables({ value: authkeyTemplates.collectVariables({ fields: propsValue.variables }) }),
        country_code: authkeyInput.digits({ value: propsValue.country_code, label: 'Country Code', required: true }),
        mobile: authkeyInput.digits({ value: propsValue.mobile, label: 'Mobile Number', required: true }),
        sid: authkeyInput.required({ value: propsValue.sid, label: 'SMS Template' }),
      },
    });
  },
});
