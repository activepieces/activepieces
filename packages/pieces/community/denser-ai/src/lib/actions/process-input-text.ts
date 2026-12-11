import { createAction, Property } from '@activepieces/pieces-framework';
import { denserAiAuth } from '../common/auth';
import { denserAiClient } from '../common/client';

export const processInputText = createAction({
  auth: denserAiAuth,
  name: 'processInputText',
  displayName: 'Process input text',
  description:
    'Sends a question to your Denser.ai chatbot and returns its answer. Each call uses one query from your Denser.ai plan.',
  audience: 'human',
  classification: 'WRITE',
  props: {
    question: Property.LongText({
      displayName: 'Question',
      description: 'The question to be processed by the chatbot',
      required: true,
    }),
    prompt: Property.LongText({
      displayName: 'Prompt',
      description:
        'The prompt to be used by the chatbot e.g., "Please provide your answer in the following format: ..."',
      required: false,
    }),
    model: Property.StaticDropdown({
      displayName: 'Model',
      description:
        'The model family the chatbot uses for this answer. Denser.ai maps older versioned names to the matching family, and runs Claude for unknown values.',
      required: false,
      options: {
        options: [
          { label: 'Claude', value: 'claude' },
          { label: 'GPT', value: 'gpt' },
          { label: 'Gemini', value: 'gemini' },
          { label: 'gpt-3.5', value: 'gpt-3.5' },
          { label: 'gpt-4o-mini', value: 'gpt-4o-mini' },
          { label: 'gpt-4', value: 'gpt-4' },
          { label: 'gpt-4o', value: 'gpt-4o' },
          { label: 'claude-3-5-sonnet', value: 'claude-3-5-sonnet' },
          { label: 'claude-3-5-haiku', value: 'claude-3-5-haiku' },
          { label: 'claude-3-7-sonnet', value: 'claude-3-7-sonnet' },
        ],
      },
      defaultValue: 'gpt-4o-mini',
    }),
    citation: Property.Checkbox({
      displayName: 'Citations',
      description: 'Whether to include citations in the response',
      required: false,
      defaultValue: false,
    }),
    conversationId: Property.ShortText({
      displayName: 'Conversation ID',
      description:
        'Continue an existing conversation. Use it together with the same User ID that started the conversation.',
      required: false,
    }),
    userId: Property.ShortText({
      displayName: 'User ID',
      description: 'Your identifier for the end user (1–256 printable characters).',
      required: false,
    }),
  },
  outputSchema: {
    fields: [
      { key: 'answer', label: 'Answer', description: 'The chatbot answer, in Markdown.' },
      {
        key: 'passages',
        label: 'Passages',
        listItems: [
          { key: 'source', label: 'Source' },
          { key: 'text', label: 'Text' },
          { key: 'score', label: 'Score', format: 'number' },
        ],
      },
      { key: 'conversationId', label: 'Conversation ID' },
      { key: 'messageId', label: 'Message ID' },
      { key: 'statusCode', label: 'Status Code' },
    ],
  },
  async run(context) {
    const { question, prompt, model, citation, conversationId, userId } = context.propsValue;
    const { apiKey, chatbotId } = context.auth.props;
    const trimmedModel = typeof model === 'string' ? model.trim() : undefined;
    return denserAiClient.queryRaw({
      auth: { apiKey, chatbotId },
      question,
      prompt: prompt ?? undefined,
      model: trimmedModel && trimmedModel.length > 0 ? trimmedModel : undefined,
      citation: citation ?? undefined,
      conversationId: conversationId?.trim() || undefined,
      userId: userId?.trim() || undefined,
    });
  },
});
