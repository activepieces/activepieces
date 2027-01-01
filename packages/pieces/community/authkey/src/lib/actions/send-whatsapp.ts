import { createAction, Property } from '@activepieces/pieces-framework';
import { authkeyAuth } from '../auth';
import { authkeyClient } from '../common/client';
import { authkeyInput } from '../common/input';
import { authkeyProps } from '../common/props';
import { authkeyTemplateProps } from '../common/template-props';
import { authkeyTemplates } from '../common/templates';

export const sendWhatsappAction = createAction({
  auth: authkeyAuth,
  name: 'send_whatsapp_template',
  classification: 'WRITE',
  displayName: 'Send WhatsApp Template Message',
  description: 'Send an approved WhatsApp template, with an optional document, image or video header.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send a Meta-approved WhatsApp template (WID) to one phone number through Authkey, filling body variables and, for media templates, a header file URL. Only approved templates can be sent. Each call sends a new, billed message, so retries duplicate.',
    idempotent: false,
  },
  props: {
    country_code: authkeyProps.countryCode({ required: true }),
    mobile: authkeyProps.mobile({ required: true }),
    wid: authkeyTemplateProps.dropdown({
      channel: 'whatsapp',
      displayName: 'WhatsApp Template',
      description: 'WhatsApp templates saved in your Authkey account.',
      required: true,
    }),
    type: Property.StaticDropdown<'text' | 'media', true>({
      displayName: 'Message Type',
      description: 'Pick Media if the template has a document, image or video header.',
      required: true,
      defaultValue: 'text',
      options: {
        disabled: false,
        options: [
          { label: 'Text', value: 'text' },
          { label: 'Media', value: 'media' },
        ],
      },
    }),
    body_values: authkeyTemplateProps.details({ channel: 'whatsapp', refresher: 'wid', displayName: 'Template Details' }),
    header_file_name: Property.ShortText({
      displayName: 'Header File Name',
      description: 'Media templates only. The file name the recipient sees, for example Invoice-1042.',
      required: false,
    }),
    header_file_url: Property.ShortText({
      displayName: 'Header File URL',
      description: 'Required when Message Type is Media. A public link to the file, for example https://example.com/invoice.pdf.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const isMedia = propsValue.type === 'media';
    const headerUrl = authkeyInput.optional({ value: propsValue.header_file_url });
    if (isMedia && !headerUrl) {
      throw new Error('Header File URL is required when Message Type is Media. Paste a public link to the file.');
    }
    if (isMedia && headerUrl && !/^https?:\/\//i.test(headerUrl)) {
      throw new Error('Header File URL must be a public link starting with https:// or http://.');
    }
    const bodyValues = authkeyInput.variables({ value: authkeyTemplates.collectVariables({ fields: propsValue.body_values }) });
    return authkeyClient.postJson({
      apiKey: auth.secret_text,
      body: {
        country_code: authkeyInput.digits({ value: propsValue.country_code, label: 'Country Code', required: true }),
        mobile: authkeyInput.digits({ value: propsValue.mobile, label: 'Mobile Number', required: true }),
        wid: authkeyInput.required({ value: propsValue.wid, label: 'WhatsApp Template' }),
        type: isMedia ? 'media' : 'text',
        bodyValues,
        headerValues: isMedia
          ? {
              headerFileName: authkeyInput.optional({ value: propsValue.header_file_name }),
              headerData: headerUrl,
            }
          : undefined,
      },
    });
  },
});
