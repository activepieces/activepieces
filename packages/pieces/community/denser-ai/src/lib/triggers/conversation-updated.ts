import { createTrigger, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { denserAiAuth } from '../common/auth';
import { DenserAiAuthValue, DenserAiConversation, denserAiClient } from '../common/client';
import {
  conversationMessagesField,
  conversationOutputFields,
  conversationPoller, SKIPPED_BACKLOG_MESSAGE,
  PollConfig,
  PollResult,
  PollState,
} from './conversation-poller';

const STATE_KEY = 'denser_ai_conversation_updated_state';

function updatedConfig({ auth, options }: { auth: DenserAiAuthValue; options: UpdatedOptions }): PollConfig {
  return {
    auth,
    field: 'updatedAt',
    keyIncludesTimestamp: true,
    filters: {
      includeMessages: options.includeMessages,
      status: options.status && options.status !== 'any' ? options.status : undefined,
    },
  };
}

function readOptions({ includeMessages, status }: { includeMessages: boolean | undefined; status: string | undefined }): UpdatedOptions {
  return { includeMessages: includeMessages === true, status };
}

async function pollUpdatedConversations({
  auth,
  options,
  storedState,
}: {
  auth: DenserAiAuthValue;
  options: UpdatedOptions;
  storedState: unknown;
}): Promise<PollResult> {
  const state = conversationPoller.isState(storedState) ? storedState : { watermark: Date.now(), seenIds: [] };
  return conversationPoller.poll({ config: updatedConfig({ auth, options }), state });
}

async function updatedBaseline({ auth, options }: { auth: DenserAiAuthValue; options: UpdatedOptions }): Promise<PollState> {
  return conversationPoller.baseline({ config: updatedConfig({ auth, options }) });
}

export const conversationUpdated = createTrigger({
  auth: denserAiAuth,
  name: 'conversation_updated',
  displayName: 'Conversation Updated',
  description:
    'Triggers when a conversation on your Denser.ai chatbot gets a new message or another update. The same conversation fires again on each later update. Checks on the polling interval.',
  classification: 'READ',
  aiMetadata: {
    description:
      'Fires each time a conversation on the connected Denser.ai chatbot is updated (a new message or another change), checked on the polling interval; the same conversation fires again on each later update. Optional status filter and an option to include the full message history. Each run gets one conversation with its updatedAt and last message.',
  },
  type: TriggerStrategy.POLLING,
  props: {
    status: Property.StaticDropdown<string>({
      displayName: 'Status',
      description: 'Only conversations with this status.',
      required: false,
      defaultValue: 'any',
      options: {
        options: [
          { label: 'Any', value: 'any' },
          { label: 'Active', value: 'active' },
          { label: 'Closed', value: 'closed' },
          { label: 'Archived', value: 'archived' },
        ],
      },
    }),
    includeMessages: Property.Checkbox({
      displayName: 'Include Messages',
      description: 'Include the full message history of each conversation. Histories can be large.',
      required: false,
      defaultValue: false,
    }),
  },
  outputSchema: { fields: [...conversationOutputFields, conversationMessagesField] },
  sampleData: {
    id: 'conv_8f3a2b1c',
    title: 'What are your opening hours?',
    status: 'active',
    clientType: 'anonymous',
    userId: 'visitor-1234',
    currentAgent: 'ai',
    createdAt: '2026-11-28T10:15:00.000Z',
    updatedAt: '2026-11-28T10:20:05.000Z',
    lastMessage: {
      content: 'Yes, we are also open on Saturdays from 10am to 2pm.',
      role: 'assistant',
      createdAt: '2026-11-28T10:20:05.000Z',
    },
    messages: [],
  },
  async onEnable(context) {
    const { apiKey, chatbotId } = context.auth.props;
    const options = readOptions({
      includeMessages: context.propsValue.includeMessages ?? undefined,
      status: context.propsValue.status ?? undefined,
    });
    await conversationPoller.enableState({
      store: context.store,
      key: STATE_KEY,
      scope: `${chatbotId}|${options.status ?? 'any'}`,
      isState: conversationPoller.isState,
      seed: () => updatedBaseline({ auth: { apiKey, chatbotId }, options }),
    });
  },
  async onDisable() {
  },
  async test(context) {
    const { apiKey, chatbotId } = context.auth.props;
    const options = readOptions({
      includeMessages: context.propsValue.includeMessages ?? undefined,
      status: context.propsValue.status ?? undefined,
    });
    const result = await denserAiClient.listConversations({
      auth: { apiKey, chatbotId },
      filters: { ...updatedConfig({ auth: { apiKey, chatbotId }, options }).filters, sortBy: 'updatedAt', sortOrder: 'desc', limit: 5 },
    });
    return result.conversations;
  },
  async run(context) {
    const { apiKey, chatbotId } = context.auth.props;
    const options = readOptions({
      includeMessages: context.propsValue.includeMessages ?? undefined,
      status: context.propsValue.status ?? undefined,
    });
    const storedState = await context.store.get(STATE_KEY);
    const { items, state, skippedBacklog } = await pollUpdatedConversations({ auth: { apiKey, chatbotId }, options, storedState });
    await context.store.put(STATE_KEY, state);
    if (skippedBacklog) {
      throw new Error(SKIPPED_BACKLOG_MESSAGE);
    }
    return items;
  },
});

export { pollUpdatedConversations, updatedBaseline };

type UpdatedOptions = { includeMessages: boolean; status: string | undefined };
