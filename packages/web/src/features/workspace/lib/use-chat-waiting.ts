import { ErrorCode } from '@activepieces/core-utils';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';

import { chatApi } from '@/features/chat/lib/chat-api';
import { api } from '@/lib/api';
import { safeStorage } from '@/lib/safe-storage';

import { useChatPanel } from './chat-panel-open';
import { useChatOn } from './use-chat-on';

function useChatWaiting(): boolean {
  const chatOn = useChatOn();
  const gateOpen = useChatPanel((s) => s.gateOpen);
  const panelMounted = useChatPanel((s) => s.panelMounted);
  const { data: pendingGate } = usePendingGate({
    enabled: chatOn && !panelMounted,
  });
  return gateOpen || (chatOn && !panelMounted && Boolean(pendingGate));
}

function useWaitingGateId(waiting: boolean): string | null {
  const { data: pendingGate } = usePendingGate({ enabled: waiting });
  return pendingGate?.gateId ?? null;
}

function usePendingGate({ enabled }: { enabled: boolean }) {
  const conversationId = useChatPanel((s) => s.conversationId);
  return useQuery({
    queryKey: ['chat-pending-gate', conversationId],
    queryFn: () => (conversationId ? pendingGateOf(conversationId) : null),
    enabled: enabled && conversationId !== null,
    retry: (failures, error) =>
      failures < MAX_RETRIES &&
      !api.isApError(error, ErrorCode.ENTITY_NOT_FOUND) &&
      !api.isApError(error, ErrorCode.FEATURE_DISABLED),
  });
}

async function pendingGateOf(conversationId: string) {
  try {
    const gate = await chatApi.getPendingGate(conversationId);
    if (gate) announceOnce(`${conversationId}:${gate.gateId}`);
    return gate;
  } catch (error) {
    if (!api.isApError(error, ErrorCode.ENTITY_NOT_FOUND)) throw error;
    useChatPanel.getState().conversationMissing();
    return null;
  }
}

function announceOnce(key: string) {
  if (safeStorage.read({ area: 'session', key: ANNOUNCED_KEY }) === key) return;
  safeStorage.write({ area: 'session', key: ANNOUNCED_KEY, value: key });
  useChatPanel.getState().announce(t('Your chat is waiting for you'));
}

const ANNOUNCED_KEY = 'chat:waiting-announced';
const MAX_RETRIES = 3;

export { useChatWaiting, useWaitingGateId };
