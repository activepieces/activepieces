import { createAction, Property } from '@activepieces/pieces-framework';
import { authkeyAuth } from '../auth';
import { authkeyClient } from '../common/client';
import { authkeyInput } from '../common/input';
import { authkeyProps } from '../common/props';

export const sendSmsAction = createAction({
  auth: authkeyAuth,
  name: 'send_sms',
  classification: 'WRITE',
  displayName: 'Send SMS',
  description: 'Send a text message you write here, with optional voice call alongside or as a fallback.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send a free-text SMS to one phone number through Authkey, optionally with a parallel or fallback voice message. Use Send SMS Using Template instead when the message is a saved Authkey template (SID). Each call sends a new, billed message, so retries duplicate.',
    idempotent: false,
  },
  props: {
    country_code: authkeyProps.countryCode({ required: true }),
    mobile: authkeyProps.mobile({ required: true }),
    message: Property.LongText({
      displayName: 'Message',
      description:
        'The text to send. For Indian numbers it must match your DLT-approved template word for word, with the variable parts filled in.',
      required: true,
    }),
    sender: authkeyProps.senderId({
      required: true,
      description: 'The approved sender ID (header) the SMS comes from, for example AUTHKY. Find it under Sender IDs in the Authkey console.',
    }),
    pe_id: Property.ShortText({
      displayName: 'DLT Entity ID',
      description: 'Needed for Indian numbers. Your Principal Entity ID from the DLT portal.',
      required: false,
    }),
    template_id: Property.ShortText({
      displayName: 'DLT Template ID',
      description: 'Needed for Indian numbers. The DLT template ID this message was approved under.',
      required: false,
    }),
    is_unicode: Property.Checkbox({
      displayName: 'Unicode Message',
      description: 'Turn on when the message has non-English characters such as Hindi or Arabic, or emoji.',
      required: false,
      defaultValue: false,
    }),
    voice: Property.LongText({
      displayName: 'Parallel Voice Message',
      description: 'Optional. Text read out in a voice call placed at the same time as the SMS.',
      required: false,
    }),
    fb1voice: Property.LongText({
      displayName: 'Fallback Voice Message',
      description: 'Optional. Text read out in a voice call placed only if the SMS is not delivered.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    return authkeyClient.get({
      apiKey: auth.secret_text,
      query: {
        country_code: authkeyInput.digits({ value: propsValue.country_code, label: 'Country Code', required: true }),
        mobile: authkeyInput.digits({ value: propsValue.mobile, label: 'Mobile Number', required: true }),
        sms: authkeyInput.required({ value: propsValue.message, label: 'Message' }),
        sender: authkeyInput.required({ value: propsValue.sender, label: 'Sender ID' }),
        pe_id: authkeyInput.optional({ value: propsValue.pe_id }),
        template_id: authkeyInput.optional({ value: propsValue.template_id }),
        is_unicode: propsValue.is_unicode ? 1 : undefined,
        voice: authkeyInput.optional({ value: propsValue.voice }),
        fb1voice: authkeyInput.optional({ value: propsValue.fb1voice }),
      },
    });
  },
});
