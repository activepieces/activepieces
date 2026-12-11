import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

export { useAssistantAvailable } from '@/features/assistant/use-assistant-available';

// TODO(home2): askAssistant -> assistantActions.ask (assistant slice), openAssistantChat -> its openChat(id), useSuppressAssistantToggle -> shell2's hook, when they land.
export function useAssistantPanelOpen(): boolean {
  return useAssistantPanel((state) => state.open);
}

export function askAssistant({ prompt }: AskAssistantParams): void {
  useChatPanel.getState().newChat(prompt);
  useAssistantPanel.getState().setOpen(true);
}

export function openAssistantChat({ chatId }: { chatId: string }): void {
  useChatPanel.getState().showConversation(chatId);
  useAssistantPanel.getState().setOpen(true);
}

export function useSuppressAssistantToggle({
  suppress,
}: {
  suppress: boolean;
}): boolean {
  return suppress;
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
