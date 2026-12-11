import { ApEdition, ApFlagId } from '@activepieces/shared';

import { startChat } from '@/features/chat';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { flagsHooks } from '@/hooks/flags-hooks';

// TODO(home2): shim. Replace with useAssistantAvailable (@/features/assistant/use-assistant-available) and useAssistantPanel (@/features/assistant/assistant-panel-store) plus the assistant slice's send API when they land.
export function useAssistantAvailable(): boolean {
  const chatOn = useChatOn();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  return chatOn && edition !== ApEdition.COMMUNITY;
}

export function useAssistantPanelOpen(): boolean {
  return useChatPanel((state) => state.open);
}

export function askAssistant({ prompt }: AskAssistantParams): void {
  startChat({ prompt });
}

export type AssistantContext = {
  kind: 'run' | 'flow' | 'connection' | 'chat';
  id: string;
  label: string;
};

type AskAssistantParams = {
  prompt: string;
  context?: AssistantContext;
};
