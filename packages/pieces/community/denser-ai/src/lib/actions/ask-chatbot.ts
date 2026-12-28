import { createAction, Property } from '@activepieces/pieces-framework';
import { denserAiAuth } from '../common/auth';
import { DenserAiContextMessage, denserAiClient } from '../common/client';

function toCitation(value: string | undefined): boolean | undefined {
  if (value === 'yes') {
    return true;
  }
  if (value === 'no') {
    return false;
  }
  return undefined;
}

function toContext(rows: unknown[] | undefined): DenserAiContextMessage[] | undefined {
  if (!Array.isArray(rows)) {
    return undefined;
  }
  const messages: DenserAiContextMessage[] = [];
  rows.forEach((row, index) => {
    if (typeof row !== 'object' || row === null) {
      return;
    }
    const role = 'role' in row && typeof row.role === 'string' ? row.role.trim() : '';
    const content = 'content' in row && typeof row.content === 'string' ? row.content.trim() : '';
    if (role === '' && content === '') {
      return;
    }
    if (role !== 'user' && role !== 'assistant') {
      throw new Error(`Context row ${index + 1}: role must be "user" or "assistant".`);
    }
    if (content === '') {
      throw new Error(`Context row ${index + 1}: content is empty.`);
    }
    messages.push({ role, content });
  });
  return messages.length > 0 ? messages : undefined;
}

export const askChatbot = createAction({
  auth: denserAiAuth,
  name: 'ask_chatbot',
  displayName: 'Ask Chatbot',
  description:
    'Asks your Denser.ai knowledge-base chatbot a question and returns the answer, with its source passages when citations are on.',
  audience: 'ai',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Asks the connected Denser.ai chatbot one question and returns its answer grounded in the chatbot knowledge base, plus the conversation_id and message_id, and the source passages when citations are on. To give earlier messages without a stored conversation, pass context as a list of {role: "user" or "assistant", content} in order; it replaces the stored history for this question. Omit context to use the stored conversation. To continue a conversation, pass a conversation_id from an earlier answer or from List Conversations together with the same user ID. Each call uses one query from the Denser.ai plan quota and generates a new answer, so it is not idempotent; do not repeat a call to re-read an answer.',
    idempotent: false,
  },
  props: {
    question: Property.LongText({
      displayName: 'Question',
      description: 'The question to ask the chatbot.',
      required: true,
    }),
    conversationId: Property.ShortText({
      displayName: 'Conversation ID',
      description:
        'Optional. Continues an existing conversation. Use it with the same User ID that started the conversation.',
      required: false,
    }),
    userId: Property.ShortText({
      displayName: 'User ID',
      description: 'Optional. Your identifier for the end user (1–256 printable characters).',
      required: false,
    }),
    prompt: Property.LongText({
      displayName: 'Prompt',
      description: 'Optional. A system prompt that applies to this question only.',
      required: false,
    }),
    context: Property.Array({
      displayName: 'Context',
      description:
        'Optional. Earlier messages to send with the question, oldest first. When set, it replaces the stored conversation history for this question.',
      required: false,
      properties: {
        role: Property.StaticDropdown<string>({
          displayName: 'Role',
          required: true,
          options: {
            options: [
              { label: 'User', value: 'user' },
              { label: 'Assistant', value: 'assistant' },
            ],
          },
        }),
        content: Property.LongText({
          displayName: 'Content',
          required: true,
        }),
      },
    }),
    model: Property.StaticDropdown<string>({
      displayName: 'Model',
      description: 'Optional. The model family to answer with. Leave as chatbot default to use the chatbot setting.',
      required: false,
      defaultValue: 'default',
      options: {
        options: [
          { label: 'Chatbot default', value: 'default' },
          { label: 'Claude', value: 'claude' },
          { label: 'GPT', value: 'gpt' },
          { label: 'Gemini', value: 'gemini' },
        ],
      },
    }),
    citation: Property.StaticDropdown<string>({
      displayName: 'Citations',
      description: 'Optional. Whether the answer should include inline citations.',
      required: false,
      defaultValue: 'default',
      options: {
        options: [
          { label: 'Chatbot default', value: 'default' },
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
    }),
  },
  outputSchema: {
    fields: [
      { key: 'answer', label: 'Answer', description: 'The chatbot answer, in Markdown.' },
      { key: 'conversation_id', label: 'Conversation ID' },
      { key: 'message_id', label: 'Message ID' },
      {
        key: 'passages',
        label: 'Passages',
        listItems: [
          { key: 'source', label: 'Source' },
          { key: 'text', label: 'Text' },
          { key: 'score', label: 'Score', format: 'number' },
        ],
      },
    ],
  },
  async run(context) {
    const { question, conversationId, userId, prompt, model, citation, context: history } = context.propsValue;
    const { apiKey, chatbotId } = context.auth.props;
    const result = await denserAiClient.query({
      auth: { apiKey, chatbotId },
      question,
      conversationId: conversationId?.trim() || undefined,
      userId: userId?.trim() || undefined,
      prompt: prompt ?? undefined,
      model: model && model !== 'default' ? model : undefined,
      citation: toCitation(citation ?? undefined),
      context: toContext(history ?? undefined),
    });
    return {
      answer: result.answer,
      conversation_id: result.conversationId,
      message_id: result.messageId,
      passages: result.passages,
    };
  },
});
