import { createAction, Property } from '@activepieces/pieces-framework';
import { farazsmsAuth } from '../common/auth';
import { farazsmsClient } from '../common/client';

export const sendPatternSmsAction = createAction({
  auth: farazsmsAuth,
  name: 'send_pattern_sms',
  classification: 'WRITE',
  displayName: 'Send Pattern SMS',
  description: 'Send a pattern or OTP SMS to a single recipient.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send a Faraz SMS pattern or OTP message to one recipient using a pattern code from the panel and optional attribute values. Use this for templated or verification messages; use Send SMS for free-form text. Each call dispatches a new message, so retries send duplicates.',
    idempotent: false,
  },
  props: {
    code: Property.ShortText({
      displayName: 'Pattern Code',
      description:
        'The pattern code from the Faraz SMS panel, for example SJ3FgPrE0C.',
      required: true,
    }),
    recipient: Property.ShortText({
      displayName: 'Recipient',
      description: 'Recipient mobile number in 09xxxxxxxxx format, for example 09121234567.',
      required: true,
    }),
    attributes: Property.Object({
      displayName: 'Attributes',
      description:
        'Pattern variable values as key-value pairs, for example verification-code = 12345.',
      required: false,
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
    return farazsmsClient.sendPatternSms({
      apiKey: context.auth.props.apiKey,
      code: context.propsValue.code,
      recipient: context.propsValue.recipient,
      attributes: context.propsValue.attributes,
      lineNumber: context.propsValue.line_number,
      defaultLineNumber: context.auth.props.lineNumber,
      numberFormat: context.propsValue.number_format,
    });
  },
});
