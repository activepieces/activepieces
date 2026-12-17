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
  const { data: pendingGate } = usePendingGate({
    enabled: chatOn && !panelMounted,
    refetchInterval: REFETCH_INTERVAL_MS,
  });
  return gateOpen || (chatOn && !panelMounted && Boolean(pendingGate));
}

function useWaitingGateId(waiting: boolean): string | null {
  const { data: pendingGate } = usePendingGate({ enabled: waiting });
  return pendingGate?.gateId ?? null;
}

function usePendingGate({
  enabled,
  refetchInterval,
}: {
  enabled: boolean;
  refetchInterval?: number;
}) {
  const conversationId = useChatPanel((s) => s.conversationId);
  return useQuery({
    queryKey: ['chat-pending-gate', conversationId],
    queryFn: () => (conversationId ? pendingGateOf(conversationId) : null),
    enabled: enabled && conversationId !== null,
    refetchInterval,
    retry: (failures, error) =>
      failures < MAX_RETRIES &&
      !api.isApError(error, ErrorCode.ENTITY_NOT_FOUND) &&
      !api.isApError(error, ErrorCode.FEATURE_DISABLED),
  });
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

export { useChatWaiting, useWaitingGateId };
