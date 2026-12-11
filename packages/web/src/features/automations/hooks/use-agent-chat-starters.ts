import { t } from 'i18next';

import { useAgentsAvailable } from '@/features/agents';
import {
  assistantBridge,
  useAssistantAvailable,
} from '@/features/assistant-shim/assistant-bridge';

export function useAgentChatStarters() {
  const assistantAvailable = useAssistantAvailable();
  const agentsAvailable = useAgentsAvailable();
  const enabled = assistantAvailable && agentsAvailable;

  const askChat = (task: string) => {
    assistantBridge.send({
      prompt: t('Build me an agent for this: {task}', { task }),
    });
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
