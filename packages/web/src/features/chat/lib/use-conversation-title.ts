import { useQuery } from '@tanstack/react-query';

import { chatApi } from './chat-api';
import { chatQueryKeys } from './chat-query-keys';
import { chatUtils } from './chat-utils';

function useConversationTitle({
  conversationId,
}: {
  conversationId: string | null;
}): { title: string | null; loading: boolean } {
  const { data, isLoading } = useQuery({
    queryKey: chatQueryKeys.conversation(conversationId),
    queryFn: () =>
      conversationId ? chatApi.getConversation(conversationId) : null,
    enabled: !!conversationId,
    staleTime: Infinity,
  });
  const title = data?.title ?? null;
  return {
    title: title ? chatUtils.sanitizeTitle(title) : null,
    loading: isLoading,
  };
}

export { useConversationTitle };
