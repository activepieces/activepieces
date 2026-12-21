import { QueryKey } from '@tanstack/react-query';

function allConversationLists(): QueryKey {
  return [CONVERSATIONS];
}

function conversationList(agentId?: string): QueryKey {
  return [CONVERSATIONS, agentId ?? 'chat'];
}

function conversation(conversationId: string | null): QueryKey {
  return [CONVERSATION, conversationId];
}

function memoryImportNudge(conversationId: string): QueryKey {
  return [MEMORY_IMPORT_NUDGE, conversationId];
}

const CONVERSATIONS = 'chat-conversations';
const CONVERSATION = 'chat-conversation';
const MEMORY_IMPORT_NUDGE = 'memory-import-nudge';

export const chatQueryKeys = {
  allConversationLists,
  conversationList,
  conversation,
  memoryImportNudge,
};
