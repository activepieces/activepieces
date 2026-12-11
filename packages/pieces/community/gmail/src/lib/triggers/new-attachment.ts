import {
  createTrigger,
  TriggerStrategy,
  Property,
  FilesService,
  isNil,
} from '@activepieces/pieces-framework';
import { GmailProps } from '../common/props';
import { gmailAuth, createGoogleClient, GmailAuthValue } from '../auth';
import { gmail as googleGmail, gmail_v1 } from '@googleapis/gmail';
import { gmailMessagePoll } from '../common/poll-messages';
import {
  parseRawMessage,
  convertAttachment,
  getFirstFiveOrAll,
} from '../common/data';
import { GmailLabel } from '../common/models';
import { newAttachmentTriggerOutputSchema } from '../output-schemas';

type Props = {
  from?: string;
  to?: string;
  subject?: string;
  label?: GmailLabel;
  category?: string;
  filenameExtension?: string;
};

export const gmailNewAttachmentTrigger = createTrigger({
  auth: gmailAuth,
  name: 'new_attachment',
  classification: 'READ',
  displayName: 'New Attachment',
  description: 'Triggers for each attachment on a new email.',
  aiMetadata: {
    description:
      'Fires when a new email carrying one or more attachments arrives, optionally narrowed by sender, recipient, subject, label, category, or file extension. Each event represents a single attachment (a multi-attachment email emits one event per attachment) along with its source message.',
  },
  props: {
    from: GmailProps.from,
    to: { ...GmailProps.to, advanced: true },
    subject: GmailProps.subject,
    label: GmailProps.label({ required: false }),
    category: { ...GmailProps.category, advanced: true },
    filenameExtension: Property.ShortText({
      displayName: 'File Extension',
      description: 'Only attachments with this extension.',
      placeholder: 'pdf',
      required: false,
    }),
  },
  outputSchema: newAttachmentTriggerOutputSchema,
  sampleData: {},
  type: TriggerStrategy.POLLING,
  async onEnable(context) {
    if (context.isRepublish && !isNil(await context.store.get('lastPoll'))) {
      return;
    }
    await context.store.put('lastPoll', Date.now());
  },
  async onDisable(context) {
    return;
  },
  async run(context) {
    const gmail = await gmailClient(context.auth);
    return gmailMessagePoll.poll({
      store: context.store,
      gmail,
      query: buildQuery(context.propsValue),
      labelIds: labelIdsOf(context.propsValue),
      toEvents: (message) =>
        toAttachmentEvents({
          message,
          extension: extensionOf(context.propsValue),
          files: context.files,
        }),
    });
  },
  async test(context) {
    const gmail = await gmailClient(context.auth);
    const events = await gmailMessagePoll.newest({
      gmail,
      query: buildQuery(context.propsValue),
      labelIds: labelIdsOf(context.propsValue),
      toEvents: (message) =>
        toAttachmentEvents({
          message,
          extension: extensionOf(context.propsValue),
          files: context.files,
        }),
    });
    return getFirstFiveOrAll(events);
  },
});

async function gmailClient(auth: GmailAuthValue): Promise<gmail_v1.Gmail> {
  const authClient = await createGoogleClient(auth);
  return googleGmail({ version: 'v1', auth: authClient });
}

function extensionOf(props: Props): string | undefined {
  return props.filenameExtension?.trim().replace(/^\./, '').toLowerCase();
}

function buildQuery(props: Props): string[] {
  const extension = extensionOf(props);
  return [
    'has:attachment',
    ...(props.from ? [`from:(${props.from})`] : []),
    ...(props.to ? [`to:(${props.to})`] : []),
    ...(props.subject ? [`subject:(${props.subject})`] : []),
    ...(props.category ? [`category:${props.category}`] : []),
    ...(extension ? [`filename:${extension}`] : []),
  ];
}

function labelIdsOf(props: Props): string[] | undefined {
  return props.label ? [props.label.id] : undefined;
}

async function toAttachmentEvents({
  message,
  extension,
  files,
}: {
  message: gmail_v1.Schema$Message;
  extension: string | undefined;
  files: FilesService;
}): Promise<unknown[]> {
  const parsedMailResponse = await parseRawMessage(message.raw as string);
  const { attachments, ...restOfParsedMailResponse } = parsedMailResponse;
  const parsedAttachments = await convertAttachment(
    extension
      ? attachments.filter((attachment) =>
          attachment.filename?.toLowerCase().endsWith(`.${extension}`)
        )
      : attachments,
    files
  );
  return parsedAttachments.map((attachment) => ({
    attachment,
    message: {
      id: message.id,
      ...restOfParsedMailResponse,
    },
  }));
}
