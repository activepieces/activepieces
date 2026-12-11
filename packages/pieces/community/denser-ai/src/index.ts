import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { denserAiAuth } from './lib/common/auth';
import { processInputText } from './lib/actions/process-input-text';
import { askChatbot } from './lib/actions/ask-chatbot';
import { listConversations } from './lib/actions/list-conversations';
import { newConversation } from './lib/triggers/new-conversation';
import { newLeadConversation } from './lib/triggers/new-lead-conversation';
import { conversationUpdated } from './lib/triggers/conversation-updated';

export const denserAi = createPiece({
  displayName: 'Denser.ai',
  auth: denserAiAuth,
  minimumSupportedRelease: '0.86.4',
  logoUrl: 'https://cdn.activepieces.com/pieces/denser-ai.png',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE],
  authors: ['sanket-a11y'],
  actions: [processInputText, askChatbot, listConversations],
  triggers: [newConversation, newLeadConversation, conversationUpdated],
});
