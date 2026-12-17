import { ErrorCode } from '@activepieces/core-utils';
import { useQuery } from '@tanstack/react-query';

import { chatApi } from '@/features/chat/lib/chat-api';
import { api } from '@/lib/api';

import { useChatPanel } from './chat-panel-open';
import { useChatOn } from './use-chat-on';

function useChatWaiting(): boolean {
  const chatOn = useChatOn();
  const gateOpen = useChatPanel((s) => s.gateOpen);
  const panelMounted = useChatPanel((s) => s.panelMounted);
  const conversationId = useChatPanel((s) => s.conversationId);
  const { data: pendingGate } = useQuery({
    queryKey: ['chat-pending-gate', conversationId],
    queryFn: () => (conversationId ? pendingGateOf(conversationId) : null),
    enabled: chatOn && !panelMounted && conversationId !== null,
    refetchInterval: REFETCH_INTERVAL_MS,
    retry: (failures, error) =>
      failures < MAX_RETRIES &&
      !api.isApError(error, ErrorCode.ENTITY_NOT_FOUND) &&
      !api.isApError(error, ErrorCode.FEATURE_DISABLED),
  });
  return gateOpen || (chatOn && !panelMounted && Boolean(pendingGate));
}

async function pendingGateOf(conversationId: string) {
  try {
    return await chatApi.getPendingGate(conversationId);
  } catch (error) {
    if (!api.isApError(error, ErrorCode.ENTITY_NOT_FOUND)) throw error;
    useChatPanel.getState().conversationMissing();
    return null;
  }
}

const REFETCH_INTERVAL_MS = 15000;
const MAX_RETRIES = 3;

export { useChatWaiting };
