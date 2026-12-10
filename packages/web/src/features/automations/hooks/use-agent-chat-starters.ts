import { t } from 'i18next';

import { startChat } from '@/features/chat';
import { platformHooks } from '@/hooks/platform-hooks';

export function useAgentChatStarters() {
  const { platform } = platformHooks.useCurrentPlatform();
  const enabled = platform.plan.chatEnabled;

  const askChat = (task: string) => {
    startChat({ prompt: t('Build me an agent for this: {task}', { task }) });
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
