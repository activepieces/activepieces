import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { z } from 'zod';
import { EmailSendResultSchema } from '../common/types';
import { createServiceNowClient, servicenowAuth } from '../common/props';

const RecipientsSchema = z.array(z.string().email()).min(1);
const OptionalRecipientsSchema = z.array(z.string().email()).optional();
const FromSchema = z.string().email().optional();

export const sendEmailAction = createAction({
  auth: servicenowAuth,
  name: 'send_email',
  classification: 'WRITE',
  displayName: 'Send Email',
  description:
    'Send an email through your ServiceNow instance using the Email API. Requires the email outbound capability to be configured.',
  audience: 'both',
  aiMetadata: {
    description:
      'Sends an email through the ServiceNow instance to one or more recipients, with subject, body (HTML supported), and optional from/cc/bcc. Use to notify people via the instance mail server. Not idempotent — each call dispatches another email. Requires at least one valid recipient address, a subject, and a body; the instance must have outbound email configured.',
    idempotent: false,
  },
  props: {
    to: Property.Array({
      displayName: 'To',
      description: 'One email address per row.',
      required: true,
    }),
    role_note: Property.MarkDown({
      value: 'The connected user needs the `email_api_send` role.',
      variant: MarkdownVariant.INFO,
    }),
    subject: Property.ShortText({
      displayName: 'Subject',
      required: true,
    }),
    body: Property.LongText({
      displayName: 'Body',
      description: 'HTML is rendered. Use <br> for a new line.',
      required: true,
    }),
    from: Property.ShortText({
      displayName: 'From',
      description:
        "ServiceNow may ignore this and use the instance's own address.",
      required: false,
      advanced: true,
    }),
    cc: Property.Array({
      displayName: 'CC',
      required: false,
    }),
    bcc: Property.Array({
      displayName: 'BCC',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'recipients',
      display: 'section',
      label: 'Recipients',
      icon: 'users',
      props: ['to', 'cc', 'bcc'],
    },
    {
      key: 'message',
      display: 'section',
      label: 'Message',
      icon: 'send',
      props: ['role_note', 'subject', 'body'],
    },
  ],
  async run(context) {
    const { to, subject, body, from, cc, bcc } = context.propsValue;

    const client = createServiceNowClient(context.auth);
    const result = await client.sendEmail({
      to: RecipientsSchema.parse(to),
      subject,
      body,
      from: FromSchema.parse(from),
      cc: OptionalRecipientsSchema.parse(cc),
      bcc: OptionalRecipientsSchema.parse(bcc),
    });

    return EmailSendResultSchema.parse(result);
  },
});
