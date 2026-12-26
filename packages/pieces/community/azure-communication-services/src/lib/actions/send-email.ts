import { createAction, Property } from '@activepieces/pieces-framework';
import { azureCommunicationServiceAuth } from '../..';
import { EmailClient, EmailMessage } from '@azure/communication-email';

export const sendEmail = createAction({
  auth: azureCommunicationServiceAuth,
  name: 'send_email',
  classification: 'WRITE',
  displayName: 'Send Email',
  description: 'Send a text or HTML email',
  audience: 'both',
  aiMetadata: {
    description:
      'Sends an email through Azure Communication Services from a verified sender address, supporting either plain-text or HTML body via the content type selector. Use to deliver transactional or notification email when the workflow is wired to an Azure Communication Services connection. Requires a sender address provisioned in the Azure resource and at least one recipient; not idempotent — each call dispatches a new message.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'recipients',
      display: 'tabs',
      label: 'Recipients',
      description:
        'Press Enter after each address. Azure allows 50 per email by default.',
      props: ['to', 'cc', 'bcc', 'reply_to'],
    },
  ],
  props: {
    from: Property.ShortText({
      displayName: 'From',
      description:
        'The MailFrom address of a domain connected to your Azure resource.',
      placeholder: 'donotreply@example.com',
      required: true,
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
      description: 'Empty: replies go to the From address.',
      placeholder: 'support@example.com',
      required: false,
    }),
    subject: Property.ShortText({
      displayName: 'Subject',
      placeholder: 'Your order has shipped',
      required: true,
    }),
    content_type: Property.Dropdown<'text' | 'html', true, typeof azureCommunicationServiceAuth>({
      auth: azureCommunicationServiceAuth,
      displayName: 'Body Type',
      refreshers: [],
      required: true,
      defaultValue: 'html',
      options: async () => {
        return {
          disabled: false,
          options: [
            { label: 'Plain Text', value: 'text' },
            { label: 'HTML', value: 'html' },
          ],
        };
      },
    }),
    content: Property.ShortText({
      displayName: 'Body',
      description: 'HTML tags are rendered only when Body Type is HTML.',
      placeholder: 'Thanks for your order!',
      required: true,
    }),
  },
  async run(context) {
    const { to, from, reply_to, subject, content_type, content, cc, bcc } =
      context.propsValue;
    const message = {
      senderAddress: from,
      content: {
        subject: subject,
        ...(content_type === 'text' && { plainText: content }),
        ...(content_type === 'html' && { html: content }),
      },
      replyTo: [
        {
          address: reply_to || from,
        },
      ],
      recipients: {
        to: toEmailAddresses(to),
        cc: toEmailAddresses(cc),
        bcc: toEmailAddresses(bcc),
      },
    } as EmailMessage;
    const client = new EmailClient(context.auth.secret_text);
    const poller = await client.beginSend(message);
    return await poller.pollUntilDone();
  },
});

function toEmailAddresses(addresses: unknown[] | undefined) {
  return (addresses ?? [])
    .filter(
      (address) =>
        address !== null &&
        address !== undefined &&
        !(typeof address === 'string' && address.trim() === '')
    )
    .map((address) => ({ address }));
}
