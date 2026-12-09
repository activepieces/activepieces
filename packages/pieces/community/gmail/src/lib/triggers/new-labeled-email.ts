import {
  createTrigger,
  TriggerStrategy,
  FilesService,
  tryCatch,
  isNil,
} from '@activepieces/pieces-framework';
import { GmailProps } from '../common/props';
import { gmailAuth, createGoogleClient } from '../auth';
import { gmail as googleGmail, gmail_v1 } from '@googleapis/gmail';
import { parseRawMessage, convertAttachment } from '../common/data';
import { newLabeledEmailTriggerOutputSchema } from '../output-schemas';

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    Number(error.code) === 404
  );
}

async function collectLabeledMessages({
  gmail,
  startHistoryId,
  labelId,
  pageToken,
  collected,
}: {
  gmail: gmail_v1.Gmail;
  startHistoryId: string;
  labelId: string;
  pageToken?: string;
  collected: LabeledMessage[];
}): Promise<{ messages: LabeledMessage[]; nextHistoryId: string | null }> {
  const { data } = await gmail.users.history.list({
    userId: 'me',
    startHistoryId,
    labelId,
    historyTypes: ['labelAdded', 'messageAdded'],
    pageToken,
  });
  let messages = collected;
  for (const record of data.history ?? []) {
    messages = [...messages, ...labeledMessagesIn({ record, labelId })];
    if (messages.length >= MAX_EMAILS_PER_CHECK && record.id) {
      return { messages, nextHistoryId: record.id };
    }
  }
  if (data.nextPageToken) {
    return collectLabeledMessages({
      gmail,
      startHistoryId,
      labelId,
      pageToken: data.nextPageToken,
      collected: messages,
    });
  }
  return { messages, nextHistoryId: data.historyId ?? null };
}

function labeledMessagesIn({
  record,
  labelId,
}: {
  record: gmail_v1.Schema$History;
  labelId: string;
}): LabeledMessage[] {
  const labelledLater = (record.labelsAdded ?? [])
    .filter((change) => change.labelIds?.includes(labelId))
    .map((change) => ({ id: change.message?.id, arrivedWithLabel: false }));
  const arrivedWithLabel = (record.messagesAdded ?? [])
    .filter((change) => change.message?.labelIds?.includes(labelId))
    .map((change) => ({ id: change.message?.id, arrivedWithLabel: true }));
  return [...labelledLater, ...arrivedWithLabel].flatMap(({ id, ...rest }) =>
    isNil(id) ? [] : [{ messageId: id, ...rest }]
  );
}

async function enrichGmailMessage({
  gmail,
  messageId,
  files,
  labelInfo,
  arrivedWithLabel,
}: {
  gmail: gmail_v1.Gmail;
  messageId: string;
  files: FilesService;
  labelInfo: {
    labelId: string;
    labelName: string;
  };
  arrivedWithLabel: boolean;
}) {
  const rawMailResponse = await gmail.users.messages.get({
    userId: 'me',
    id: messageId,
    format: 'raw',
  });

  const threadResponse = await gmail.users.threads.get({
    userId: 'me',
    id: rawMailResponse.data.threadId!,
  });

  const parsedMailResponse = await parseRawMessage(
    rawMailResponse.data.raw as string
  );

  const internalDate = Number(rawMailResponse.data.internalDate);

  return {
    message: {
      ...parsedMailResponse,
      attachments: await convertAttachment(
        parsedMailResponse.attachments,
        files
      ),
    },
    thread: threadResponse.data,
    labelInfo: {
      ...labelInfo,
      addedAt:
        arrivedWithLabel && Number.isFinite(internalDate)
          ? internalDate
          : Date.now(),
    },
  };
}

export const gmailNewLabeledEmailTrigger = createTrigger({
  auth: gmailAuth,
  name: 'new_labeled_email',
  classification: 'READ',
  displayName: 'New Labeled Email',
  description: 'Triggers when this label is added to an email.',
  aiMetadata: {
    description:
      'Fires when the specified label is applied to an email (either newly received with the label or labeled afterward). Each event represents one message that just gained that label, with its parsed contents and label info.',
  },
  props: {
    label: GmailProps.label({
      required: true,
      description: 'Emails that receive this label start the flow.',
    }),
  },
  outputSchema: newLabeledEmailTriggerOutputSchema,
  sampleData: {},
  type: TriggerStrategy.POLLING,
  onEnable: async (context) => {
    if (
      context.isRepublish &&
      !isNil(await context.store.get('lastHistoryId'))
    ) {
      return;
    }
    const authClient = await createGoogleClient(context.auth);
    const gmail = googleGmail({ version: 'v1', auth: authClient });

    const profile = await gmail.users.getProfile({
      userId: 'me',
    });

    await context.store.put('lastHistoryId', profile.data.historyId);
  },
  onDisable: async (context) => {
    if (context.isRepublish) {
      return;
    }
    await context.store.delete('lastHistoryId');
  },
  run: async (context) => {
    const authClient = await createGoogleClient(context.auth);
    const gmail = googleGmail({ version: 'v1', auth: authClient });
    const labelId = context.propsValue.label.id;

    const lastHistoryId = await context.store.get<string>('lastHistoryId');

    const { data: collected, error } = await tryCatch(() =>
      collectLabeledMessages({
        gmail,
        startHistoryId: lastHistoryId as string,
        labelId,
        collected: [],
      })
    );
    if (error) {
      if (!isNotFoundError(error)) {
        throw error;
      }
      const profile = await gmail.users.getProfile({ userId: 'me' });
      await context.store.put('lastHistoryId', profile.data.historyId);
      return [];
    }

    const uniqueMessages = [
      ...new Map(
        collected.messages.map((message) => [message.messageId, message])
      ).values(),
    ];

    const results = [];
    for (const { messageId, arrivedWithLabel } of uniqueMessages) {
      const { data: enrichedMessage, error: enrichError } = await tryCatch(() =>
        enrichGmailMessage({
          gmail,
          messageId,
          files: context.files,
          labelInfo: {
            labelId,
            labelName: context.propsValue.label.name,
          },
          arrivedWithLabel,
        })
      );
      if (enrichError) {
        if (isNotFoundError(enrichError)) {
          continue;
        }
        throw enrichError;
      }
      results.push({ id: messageId, data: enrichedMessage });
    }

    if (collected.nextHistoryId) {
      await context.store.put('lastHistoryId', collected.nextHistoryId);
    }

    return results;
  },
  test: async (context) => {
    const authClient = await createGoogleClient(context.auth);
    const gmail = googleGmail({ version: 'v1', auth: authClient });

    const messagesResponse = await gmail.users.messages.list({
      userId: 'me',
      labelIds: [context.propsValue.label.id],
      maxResults: 5,
    });

    const results = [];

    if (messagesResponse.data.messages) {
      for (const message of messagesResponse.data.messages) {
        const messageId = message.id;
        if (!messageId) {
          continue;
        }
        const enrichedMessage = await enrichGmailMessage({
          gmail,
          messageId: messageId,
          files: context.files,
          labelInfo: {
            labelId: context.propsValue.label.id,
            labelName: context.propsValue.label.name,
          },
          arrivedWithLabel: false,
        });

        results.push({
          id: messageId,
          data: enrichedMessage,
        });
      }
    }

    return results;
  },
});

const MAX_EMAILS_PER_CHECK = 20;

type LabeledMessage = {
  messageId: string;
  arrivedWithLabel: boolean;
};
