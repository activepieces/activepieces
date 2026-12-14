import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { denserAiAuth } from '../common/auth';
import { DenserAiAuthValue, DenserAiConversation, denserAiClient } from '../common/client';
import { conversationOutputFields, conversationPoller, SKIPPED_BACKLOG_MESSAGE, PollConfig, PollResult, PollState } from './conversation-poller';

const STATE_KEY = 'denser_ai_new_lead_conversation_state';

function leadConfig({ auth }: { auth: DenserAiAuthValue }): PollConfig {
  return { auth, field: 'createdAt', keyIncludesTimestamp: false, filters: { clientType: 'lead' } };
}

async function pollNewLeadConversations({
  auth,
  storedState,
}: {
  auth: DenserAiAuthValue;
  storedState: unknown;
}): Promise<PollResult> {
  const state = conversationPoller.isState(storedState) ? storedState : { watermark: Date.now(), seenIds: [] };
  return conversationPoller.poll({ config: leadConfig({ auth }), state });
}

async function leadBaseline({ auth }: { auth: DenserAiAuthValue }): Promise<PollState> {
  return conversationPoller.baseline({ config: leadConfig({ auth }) });
}

export const newLeadConversation = createTrigger({
  auth: denserAiAuth,
  name: 'new_lead_conversation',
  displayName: 'New Lead Conversation',
  description:
    'Triggers when a new conversation starts with a lead (a visitor who filled in the lead form) on your Denser.ai chatbot. Checks on the polling interval.',
  classification: 'READ',
  aiMetadata: {
    description:
      'Fires once for each new conversation started by a lead (clientType lead) with the connected Denser.ai chatbot, checked on the polling interval. Needs no inputs. Each run gets one conversation: id, title, status, userId, createdAt, updatedAt and the last message.',
  },
  type: TriggerStrategy.POLLING,
  props: {},
  outputSchema: { fields: conversationOutputFields },
  sampleData: {
    id: 'conv_4d91e7aa',
    title: 'Pricing for the team plan',
    status: 'active',
    clientType: 'lead',
    userId: 'lead-5678',
    currentAgent: 'ai',
    createdAt: '2026-11-28T11:02:00.000Z',
    updatedAt: '2026-11-28T11:03:40.000Z',
    lastMessage: {
      content: 'The team plan starts at $99 per month.',
      role: 'assistant',
      createdAt: '2026-11-28T11:03:40.000Z',
    },
    messages: [],
  },
  async onEnable(context) {
    const { apiKey, chatbotId } = context.auth.props;
    await conversationPoller.enableState({
      store: context.store,
      key: STATE_KEY,
      scope: chatbotId,
      isState: conversationPoller.isState,
      seed: () => leadBaseline({ auth: { apiKey, chatbotId } }),
    });
  },
  async onDisable() {
  },
  async test(context) {
    const { apiKey, chatbotId } = context.auth.props;
    const result = await denserAiClient.listConversations({
      auth: { apiKey, chatbotId },
      filters: { clientType: 'lead', sortBy: 'createdAt', sortOrder: 'desc', includeMessages: false, limit: 5 },
    });
    return result.conversations;
  },
  async run(context) {
    const { apiKey, chatbotId } = context.auth.props;
    const storedState = await context.store.get(STATE_KEY);
    const { items, state, skippedBacklog } = await pollNewLeadConversations({ auth: { apiKey, chatbotId }, storedState });
    await context.store.put(STATE_KEY, state);
    if (skippedBacklog) {
      throw new Error(SKIPPED_BACKLOG_MESSAGE);
    }
    return items;
  },
});

export { pollNewLeadConversations, leadBaseline };
