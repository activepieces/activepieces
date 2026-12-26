import { createAction, Property } from '@activepieces/pieces-framework';
import { farazsmsAuth } from '../common/auth';
import { farazsmsClient } from '../common/client';

export const sendSmsAction = createAction({
  auth: farazsmsAuth,
  name: 'send_sms',
  classification: 'WRITE',
  displayName: 'Send SMS',
  description: 'Send a simple SMS to one or more recipients.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send a simple Faraz SMS text message to one or more Iranian mobile numbers in 09xxxxxxxxx format. Use this for free-form notifications; use Send Pattern SMS for OTP or templated messages. Each call dispatches a new message, so retries send duplicates.',
    idempotent: false,
  },
  props: {
    text: Property.LongText({
      displayName: 'Message',
      description: 'The SMS text to send.',
      required: true,
    }),
    recipients: Property.Array({
      displayName: 'Recipients',
      description:
        'Recipient mobile numbers in 09xxxxxxxxx format, for example 09121234567.',
      required: true,
      properties: {
        phone: Property.ShortText({
          displayName: 'Phone Number',
          description: 'Iranian mobile number such as 09121234567.',
          required: true,
        }),
      },
    }),
    line_number: Property.ShortText({
      displayName: 'Line Number',
      description:
        'Sender line from your Faraz SMS panel, for example 90008361. Leave empty to use the default line on the connection.',
      required: false,
    }),
    number_format: Property.StaticDropdown({
      displayName: 'Number Format',
      description: 'Digit format used in the message. Defaults to english.',
      required: false,
      defaultValue: 'english',
      options: {
        options: [
          { label: 'English', value: 'english' },
          { label: 'Persian', value: 'persian' },
        ],
      },
    }),
  },
  async run(context) {
    return farazsmsClient.sendSimpleSms({
      apiKey: context.auth.props.apiKey,
      text: context.propsValue.text,
      recipients: context.propsValue.recipients,
      lineNumber: context.propsValue.line_number,
      defaultLineNumber: context.auth.props.lineNumber,
      numberFormat: context.propsValue.number_format,
    });
  },
});
