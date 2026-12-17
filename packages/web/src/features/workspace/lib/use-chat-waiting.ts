import { useQuery } from '@tanstack/react-query';

import { chatApi } from '@/features/chat/lib/chat-api';

import { useChatPanel } from './chat-panel-open';

function useChatWaiting(): boolean {
  const gateOpen = useChatPanel((s) => s.gateOpen);
  const panelMounted = useChatPanel((s) => s.panelMounted);
  const conversationId = useChatPanel((s) => s.conversationId);
  const { data: pendingGate } = useQuery({
    queryKey: ['chat-pending-gate', conversationId],
    queryFn: () =>
      conversationId ? chatApi.getPendingGate(conversationId) : null,
    enabled: !panelMounted && conversationId !== null,
  });
  return gateOpen || (!panelMounted && Boolean(pendingGate));
}

export { useChatWaiting };
