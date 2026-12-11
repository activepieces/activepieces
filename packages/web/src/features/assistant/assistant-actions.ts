import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

import {
  AssistantPageContext,
  assistantContextUtils,
} from './assistant-context';
import { useAssistantPanel } from './assistant-panel-store';

function ask({
  prompt,
  context,
}: {
  prompt: string;
  context?: AssistantAskContext;
}): void {
  assistantContextUtils.focus(context ? pageContextOf(context) : null);
  useChatPanel.getState().newChat(prompt);
  useAssistantPanel.getState().setOpen(true);
}

function openChat({ chatId }: { chatId: string }): void {
  useChatPanel.getState().showConversation(chatId);
  useAssistantPanel.getState().setOpen(true);
}

function open(): void {
  useAssistantPanel.getState().setOpen(true);
}

function pageContextOf(context: AssistantAskContext): AssistantPageContext {
  const items = context.items ?? [];
  return {
    kind: context.kind,
    id: context.id ?? (items.length === 1 ? items[0].id : undefined),
    label:
      items.length === 1 && context.label !== items[0].name
        ? `${context.label} · ${items[0].name}`
        : context.label,
    ...(items.length > 1
      ? { selection: { ids: items.map((item) => item.id), noun: context.noun } }
      : {}),
  };
}

export const assistantActions = { ask, openChat, open };

export type AssistantAskContext = {
  kind: AssistantPageContext['kind'];
  label: string;
  id?: string;
  noun?: string;
  items?: { id: string; name: string; type?: string }[];
};
