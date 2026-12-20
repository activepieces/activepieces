import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { DenserAiError, denserAiClient } from './client';

export const denserAiAuth = PieceAuth.CustomAuth({
  description: `Connect one Denser.ai agent (formerly called a chatbot). Each agent has its own API key.

1. Open the agent in Denser.ai and go to **Channels → API**. Make sure the API channel is **On**.
2. Go to the agent's **Settings**, find the API key, and copy it (use **Replace key** if you need a new one; the old key then stops working).
3. Copy the agent ID (it starts with \`chatbot_\`) from the [agents dashboard](https://denser.ai/u/chatbots).`,
  props: {
    chatbotId: Property.ShortText({
      displayName: 'Chatbot ID',
      description:
        'The Chatbot ID is available on the [main dashboard of Denser Chatbot](https://denser.ai/u/chatbots). Simply choose the ID of the chatbot you want',
      required: true,
    }),
    apiKey: PieceAuth.SecretText({
      displayName: 'API key',
      description: "The agent's API key, from the agent's Settings in Denser.ai.",
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    try {
      await denserAiClient.listConversations({
        auth: { chatbotId: auth.chatbotId, apiKey: auth.apiKey },
        filters: { limit: 1, includeMessages: false, includeMetadata: false },
        withLastMessage: false,
      });
      return { valid: true };
    } catch (error) {
      if (error instanceof DenserAiError && error.status === 401) {
        return { valid: false, error: "Invalid API key. Copy the key from the agent's Settings in Denser.ai (or use Replace key) and paste it here." };
      }
      if (error instanceof DenserAiError && error.status === 403) {
        return { valid: false, error: "The API channel is turned off for this agent. Turn it on in Denser.ai under the agent's Channels → API." };
      }
      return {
        valid: false,
        error: error instanceof Error ? error.message : 'Could not verify the Denser.ai connection.',
      };
    }
  },
  required: true,
});
