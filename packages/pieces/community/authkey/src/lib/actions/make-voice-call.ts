import { createAction, Property } from '@activepieces/pieces-framework';
import { authkeyAuth } from '../auth';
import { authkeyClient } from '../common/client';
import { authkeyInput } from '../common/input';
import { authkeyProps } from '../common/props';
import { authkeyTemplateProps } from '../common/template-props';
import { authkeyTemplates } from '../common/templates';

export const makeVoiceCallAction = createAction({
  auth: authkeyAuth,
  name: 'make_voice_call',
  classification: 'WRITE',
  displayName: 'Make Voice Call',
  description: 'Call a phone number and read out a message, with an optional SMS if the call fails.',
  audience: 'both',
  aiMetadata: {
    description:
      'Place an automated voice call through Authkey that reads out either free text or a saved voice template (VID), with an optional fallback SMS. Use for urgent alerts or users who cannot read SMS. Each call places a new, billed call, so retries duplicate.',
    idempotent: false,
  },
  props: {
    country_code: authkeyProps.countryCode({ required: true }),
    mobile: authkeyProps.mobile({ required: true }),
    info: Property.MarkDown({
      value: 'Fill **either** Voice Message (text read out as is) **or** Voice Template (a template saved in Authkey), not both.',
    }),
    voice: Property.LongText({
      displayName: 'Voice Message',
      description: 'The text to read out, for example "Your order 1042 has shipped".',
      required: false,
    }),
    vid: authkeyTemplateProps.dropdown({
      channel: 'voice',
      displayName: 'Voice Template',
      description: 'Voice templates saved in your Authkey account. Leave empty to use Voice Message instead.',
      required: false,
    }),
    variables: authkeyTemplateProps.details({ channel: 'voice', refresher: 'vid', displayName: 'Template Details' }),
    fb1sms: Property.LongText({
      displayName: 'Fallback SMS Message',
      description: 'Optional. SMS sent only if the call is not answered.',
      required: false,
    }),
    sender: authkeyProps.senderId({
      required: false,
      description: 'Required when Fallback SMS Message is filled. The approved sender ID the fallback SMS comes from.',
    }),
  },
  async run({ auth, propsValue }) {
    const voice = authkeyInput.optional({ value: propsValue.voice });
    const vid = authkeyInput.optional({ value: propsValue.vid });
    if (!voice && !vid) {
      throw new Error('Fill Voice Message or pick a Voice Template so the call has something to say.');
    }
    if (voice && vid) {
      throw new Error('Fill only one of Voice Message or Voice Template, not both.');
    }
    const fallbackSms = authkeyInput.optional({ value: propsValue.fb1sms });
    const sender = authkeyInput.optional({ value: propsValue.sender });
    if (fallbackSms && !sender) {
      throw new Error('Sender ID is required when Fallback SMS Message is filled.');
    }
    return authkeyClient.get({
      apiKey: auth.secret_text,
      query: {
        ...(vid ? authkeyInput.variables({ value: authkeyTemplates.collectVariables({ fields: propsValue.variables }) }) : {}),
        country_code: authkeyInput.digits({ value: propsValue.country_code, label: 'Country Code', required: true }),
        mobile: authkeyInput.digits({ value: propsValue.mobile, label: 'Mobile Number', required: true }),
        voice,
        vid,
        fb1sms: fallbackSms,
        sender: fallbackSms ? sender : undefined,
      },
    });
  },
});
