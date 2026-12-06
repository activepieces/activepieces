import { ApFile, createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { spreadIfDefined } from '@activepieces/pieces-framework';

import { mailerooAuth } from '../auth';
import { buildAttachmentList, toEmailObjects } from '../common';

export const sendEmail = createAction({
  auth: mailerooAuth,
  name: 'sendEmail',
  classification: 'WRITE',
  displayName: 'Send Email',
  description: 'Send a plain-text or HTML email.',
  audience: 'human',
  aiMetadata: {
    description: 'Sends a custom email through Maileroo with inline subject and body content (plain text or HTML), optionally with CC/BCC, reply-to, file attachments, and open/click tracking. Choose this to compose and deliver a one-off message; use the template action instead when the body comes from a saved Maileroo template. The sender address must belong to a verified domain, and the content type prop must match whether the content is plain or HTML. Not idempotent: each call dispatches a new email.',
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
      description: 'Up to 255 characters.',
      placeholder: 'Your March invoice',
      required: true,
    }),
    content_type: Property.StaticDropdown({
      displayName: 'Body Type',
      display: 'cards',
      required: true,
      defaultValue: 'text',
      options: {
        disabled: false,
        options: [
          { label: 'Plain Text', value: 'text', icon: 'text' },
          { label: 'HTML', value: 'html', icon: 'code' },
        ],
      },
    }),
    content: Property.ShortText({
      displayName: 'Body',
      description: 'Write HTML markup when Body Type is HTML.',
      placeholder: 'Hi Jane, thanks for signing up.',
      required: true,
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
      cc,
      bcc,
      reply_to,
      content,
      content_type,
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
      ...spreadIfDefined('cc', cc && cc.length > 0 ? toEmailObjects(cc) : undefined),
      ...spreadIfDefined('bcc', bcc && bcc.length > 0 ? toEmailObjects(bcc) : undefined),
      ...spreadIfDefined('reply_to', reply_to ? [{ address: reply_to }] : undefined),
      ...(content_type === 'html' ? { html: content } : { plain: content }),
      ...spreadIfDefined('tracking', tracking ?? undefined),
      ...spreadIfDefined('attachments', mappedAttachments.length > 0 ? mappedAttachments : undefined),
    };

    const res = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: 'https://smtp.maileroo.com/api/v2/emails',
      body,
      headers: {
        'X-API-Key': context.auth.props.apiKey,
        'Content-Type': 'application/json',
      },
    });

    return res.body;
  },
});


