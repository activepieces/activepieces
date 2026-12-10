import { t } from 'i18next';
import { useNavigate } from 'react-router-dom';

import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { platformHooks } from '@/hooks/platform-hooks';
import { CHAT_ROUTE } from '@/lib/route-utils';

export function useAgentChatStarters() {
  const navigate = useNavigate();
  const { platform } = platformHooks.useCurrentPlatform();
  const enabled = platform.plan.chatEnabled;

  const askChat = (task: string) => {
    useChatPanel
      .getState()
      .newChat(t('Build me an agent for this: {task}', { task }));
    navigate(CHAT_ROUTE);
  };

  return {
    enabled,
    starters: enabled ? agentChatStarters() : [],
    askChat,
  };
}

function agentChatStarters(): string[] {
  return [
    t('Triage support tickets'),
    t('Research a company'),
    t('Enrich a lead'),
  ];
}
