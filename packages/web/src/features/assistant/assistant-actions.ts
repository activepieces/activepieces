import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

import { useAssistantPanel } from './assistant-panel-store';

function ask({ prompt }: { prompt: string }): void {
  useChatPanel.getState().newChat(prompt);
  useAssistantPanel.getState().setOpen(true);
}

function open(): void {
  useAssistantPanel.getState().setOpen(true);
}

export const assistantActions = { ask, open };
