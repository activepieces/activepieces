import { ApFile, createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { spreadIfDefined } from '@activepieces/pieces-framework';

import { mailerooAuth } from '../auth';
import { buildAttachmentList, toEmailObjects } from '../common';
import { mailerooSendFromTemplateOutputSchema } from '../output-schemas';

export const sendFromTemplate = createAction({
  auth: mailerooAuth,
  name: 'sendFromTemplate',
  outputSchema: mailerooSendFromTemplateOutputSchema,
  classification: 'WRITE',
  displayName: 'Send Email using Template',
  description: 'Send an email built from a saved Maileroo template.',
  audience: 'both',
  aiMetadata: {
    description: 'Sends an email through Maileroo whose body is rendered from a saved template, passing key-value template data to fill its {{ variable }} placeholders (subject also supports these). Choose this over the plain send action when the message content lives in a Maileroo template; supports CC/BCC, reply-to, attachments, and tracking. Requires a numeric template_id from the Templates dashboard, and the sender address must be on a verified domain. Not idempotent: each call dispatches a new email.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'recipients',
      display: 'tabs',
      label: 'Recipients',
      description: 'Press Enter after each address.',
      props: ['to', 'cc', 'bcc', 'reply_to'],
    },
  ],
  props: {
    connection_note: Property.MarkDown({
      value: 'Use a Maileroo connection made with a **Sending Key**.',
      variant: MarkdownVariant.INFO,
    }),
    from: Property.ShortText({
      displayName: 'From Email',
      description: 'Must be an address on a domain you verified in Maileroo.',
      placeholder: 'jane@acme.com',
      required: true,
    }),
    from_name: Property.ShortText({
      displayName: 'Sender Name',
      description: 'Name shown in the inbox instead of your address.',
      placeholder: 'Jane at Acme',
      required: false,
    }),
    to: Property.Array({
      displayName: 'To',
      required: true,
    }),
    cc: Property.Array({
      displayName: 'Cc',
      required: false,
    }),
    bcc: Property.Array({
      displayName: 'Bcc',
      required: false,
    }),
    reply_to: Property.ShortText({
      displayName: 'Reply To',
      description: 'Replies go to this address instead of the sender.',
      placeholder: 'support@acme.com',
      required: false,
    }),
    subject: Property.ShortText({
      displayName: 'Subject',
      description: "Up to 255 characters. Can use the template's variables.",
      placeholder: 'Your March invoice',
      required: true,
    }),
    template_id: Property.Number({
      displayName: 'Template ID',
      description: 'Find it on the Templates page in Maileroo.',
      required: true,
    }),
    template_data: Property.Object({
      displayName: 'Template Data',
      description: "Values for the template's variables, keyed by variable name.",
      required: false,
    }),
    attachments: Property.Array({
      displayName: 'Attachments',
      required: false,
      properties: {
        file: Property.File({
          displayName: 'File',
          required: true,
        }),
      },
    }),
    tracking: Property.Checkbox({
      displayName: 'Track Opens and Clicks',
      description: 'When off, this email is not tracked, whatever your account setting.',
      required: false,
    }),
  },
  async run(context) {
    const {
      from,
      from_name,
      to,
      subject,
      template_id,
      template_data,
      cc,
      bcc,
      reply_to,
      tracking,
    } = context.propsValue;

    const attachments = context.propsValue.attachments as Array<{ file: ApFile }> ?? []

    const mappedAttachments = buildAttachmentList(attachments ?? []);

    const body = {
      from: {
        address: from,
        ...spreadIfDefined('display_name', from_name),
      },
      to: toEmailObjects(to),
      subject,
      template_id,
      ...spreadIfDefined('template_data', template_data),
      ...spreadIfDefined('cc', cc && cc.length > 0 ? toEmailObjects(cc) : undefined),
      ...spreadIfDefined('bcc', bcc && bcc.length > 0 ? toEmailObjects(bcc) : undefined),
      ...spreadIfDefined('reply_to', reply_to ? [{ address: reply_to }] : undefined),
      ...spreadIfDefined('tracking', tracking ?? undefined),
      ...spreadIfDefined('attachments', mappedAttachments.length > 0 ? mappedAttachments : undefined),
    };

    const res = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: 'https://smtp.maileroo.com/api/v2/emails/template',
      body,
      headers: {
        'X-API-Key': context.auth.props.apiKey,
        'Content-Type': 'application/json',
      },
    });

    return res.body;
  },
});
