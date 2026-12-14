import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { denserAiAuth } from '../common/auth';
import { DenserAiAuthValue, DenserAiConversation, denserAiClient } from '../common/client';
import { conversationOutputFields, conversationPoller, PollConfig, SKIPPED_BACKLOG_MESSAGE } from './conversation-poller';

const STATE_KEY = 'denser_ai_new_conversation_state';

function config({ auth }: { auth: DenserAiAuthValue }): PollConfig {
  return { auth, field: 'createdAt', keyIncludesTimestamp: false, filters: {} };
}

function isLegacyState(value: unknown): value is LegacyState {
  return (
    typeof value === 'object' &&
    value !== null &&
    'lastCreatedAt' in value &&
    typeof value.lastCreatedAt === 'number' &&
    'seenIds' in value &&
    Array.isArray(value.seenIds)
  );
}

async function pollNewConversations({
  auth,
  storedState,
}: {
  auth: DenserAiAuthValue;
  storedState: unknown;
}): Promise<{ items: DenserAiConversation[]; state: LegacyState; skippedBacklog: boolean }> {
  const state = isLegacyState(storedState)
    ? { watermark: storedState.lastCreatedAt, seenIds: storedState.seenIds }
    : { watermark: Date.now(), seenIds: [] };
  const result = await conversationPoller.poll({ config: config({ auth }), state });
  return { items: result.items, state: { lastCreatedAt: result.state.watermark, seenIds: result.state.seenIds }, skippedBacklog: result.skippedBacklog };
}

async function initialState({ auth }: { auth: DenserAiAuthValue }): Promise<LegacyState> {
  const state = await conversationPoller.baseline({ config: config({ auth }) });
  return { lastCreatedAt: state.watermark, seenIds: state.seenIds };
}

export const newConversation = createTrigger({
  auth: denserAiAuth,
  name: 'new_conversation',
  displayName: 'New Conversation',
  description:
    'Triggers when a new conversation starts with your Denser.ai chatbot. Checks for new conversations on the polling interval.',
  classification: 'READ',
  aiMetadata: {
    description:
      'Fires once for each new conversation started with the connected Denser.ai chatbot, checked on the polling interval. Needs no inputs. Each run gets one conversation: id, title, status, clientType, userId, createdAt, updatedAt and the last message.',
  },
  type: TriggerStrategy.POLLING,
  props: {},
  outputSchema: { fields: conversationOutputFields },
  sampleData: {
    id: 'conv_8f3a2b1c',
    title: 'What are your opening hours?',
    status: 'active',
    clientType: 'anonymous',
    userId: 'visitor-1234',
    currentAgent: 'ai',
    createdAt: '2026-11-28T10:15:00.000Z',
    updatedAt: '2026-11-28T10:16:12.000Z',
    lastMessage: {
      content: 'We are open Monday to Friday, 9am to 5pm.',
      role: 'assistant',
      createdAt: '2026-11-28T10:16:12.000Z',
    },
    messages: [],
  },
  async onEnable(context) {
    const { apiKey, chatbotId } = context.auth.props;
    await conversationPoller.enableState({
      store: context.store,
      key: STATE_KEY,
      scope: chatbotId,
      isState: isLegacyState,
      seed: () => initialState({ auth: { apiKey, chatbotId } }),
    });
  },
  async onDisable() {
  },
  async test(context) {
    const { apiKey, chatbotId } = context.auth.props;
    const result = await denserAiClient.listConversations({
      auth: { apiKey, chatbotId },
      filters: { sortBy: 'createdAt', sortOrder: 'desc', includeMessages: false, limit: 5 },
    });
    return result.conversations;
  },
  async run(context) {
    const { apiKey, chatbotId } = context.auth.props;
    const storedState = await context.store.get(STATE_KEY);
    const { items, state, skippedBacklog } = await pollNewConversations({ auth: { apiKey, chatbotId }, storedState });
    await context.store.put(STATE_KEY, state);
    if (skippedBacklog) {
      throw new Error(SKIPPED_BACKLOG_MESSAGE);
    }
    return items;
  },
});

export { pollNewConversations, initialState };

type LegacyState = { lastCreatedAt: number; seenIds: string[] };
