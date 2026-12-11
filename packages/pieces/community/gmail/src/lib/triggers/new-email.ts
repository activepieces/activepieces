import {
  createTrigger,
  TriggerStrategy,
  FilesService,
  isNil,
} from '@activepieces/pieces-framework';
import { GmailLabel } from '../common/models';
import { GmailProps } from '../common/props';
import { gmailAuth, createGoogleClient, GmailAuthValue } from '../auth';
import {
  parseRawMessage,
  convertAttachment,
  getFirstFiveOrAll,
} from '../common/data';
import { gmail as googleGmail, gmail_v1 } from '@googleapis/gmail';
import { gmailMessagePoll } from '../common/poll-messages';
import { gmailNewEmailReceivedTriggerOutputSchema } from '../output-schemas';

export const gmailNewEmailTrigger = createTrigger({
  auth: gmailAuth,
  name: 'gmail_new_email_received',
  classification: 'READ',
  displayName: 'New Email',
  description: 'Triggers when a new email matching the filters arrives.',
  aiMetadata: {
    description:
      'Fires when a new email arrives in the connected Gmail account, optionally narrowed by sender, recipient, subject, label, or category filters. Each event represents one newly received message with its parsed contents and thread.',
  },
  props: {
    subject: GmailProps.subject,
    from: GmailProps.from,
    to: { ...GmailProps.to, advanced: true },
    label: GmailProps.label({ required: false }),
    category: { ...GmailProps.category, advanced: true },
  },
  outputSchema: gmailNewEmailReceivedTriggerOutputSchema,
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
        toEmailEvents({ gmail, message, files: context.files }),
    });
  },
  async test(context) {
    const gmail = await gmailClient(context.auth);
    const events = await gmailMessagePoll.newest({
      gmail,
      query: buildQuery(context.propsValue),
      labelIds: labelIdsOf(context.propsValue),
      toEvents: (message) =>
        toEmailEvents({ gmail, message, files: context.files }),
    });
    return getFirstFiveOrAll(events);
  },
});

async function gmailClient(auth: GmailAuthValue): Promise<gmail_v1.Gmail> {
  const authClient = await createGoogleClient(auth);
  return googleGmail({ version: 'v1', auth: authClient });
}

function buildQuery(props: PropsValue): string[] {
  return [
    ...(props.from ? [`from:(${props.from})`] : []),
    ...(props.to ? [`to:(${props.to})`] : []),
    ...(props.subject ? [`subject:(${props.subject})`] : []),
    ...(props.category ? [`category:${props.category}`] : []),
  ];
}

function labelIdsOf(props: PropsValue): string[] | undefined {
  return props.label ? [props.label.id] : undefined;
}

async function toEmailEvents({
  gmail,
  message,
  files,
}: {
  gmail: gmail_v1.Gmail;
  message: gmail_v1.Schema$Message;
  files: FilesService;
}): Promise<unknown[]> {
  const threadResponse = await gmail.users.threads.get({
    userId: 'me',
    id: message.threadId!,
  });
  const parsedMailResponse = await parseRawMessage(message.raw as string);
  return [
    {
      message: {
        id: message.id,
        ...parsedMailResponse,
        attachments: await convertAttachment(
          parsedMailResponse.attachments,
          files
        ),
      },
      thread: {
        data: threadResponse.data,
      },
    },
  ];
}

interface PropsValue {
  from: string | undefined;
  to: string | undefined;
  subject: string | undefined;
  label: GmailLabel | undefined;
  category: string | undefined;
}
