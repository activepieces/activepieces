import { t } from 'i18next';

import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

/*
 * TODO(assistant slice): local shim. Replace with
 *   - `useAssistantAvailable` from `@/features/assistant/use-assistant-available`
 *   - `useAssistantPanel()` from `@/features/assistant/assistant-panel-store`
 *     plus its send / context API (`useAssistantContext`, send with context),
 * then delete this file. Callers only use `useAssistantAvailable`,
 * `assistantBridge.send` and `assistantBridge.ask`.
 */

function send({
  prompt,
  context,
}: {
  prompt: string;
  context?: AssistantContext;
}): void {
  open(context ? `${prompt}\n\n${describe(context)}` : prompt);
}

function ask({ context }: { context: AssistantContext }): void {
  open(`${t('Help me with these.')}\n\n${describe(context)}`);
}

function open(prompt: string): void {
  useChatPanel.getState().newChat(prompt);
  useAssistantPanel.getState().setOpen(true);
}

function describe(context: AssistantContext): string {
  const items = context.items
    .map((item) => `${item.name} [${item.type ?? context.kind} ${item.id}]`)
    .join(', ');
  return t('Sees: {label} ({names})', { label: context.label, names: items });
}

export { useAssistantAvailable };
export const assistantBridge = { send, ask };

export type AssistantContext = {
  kind: 'automations' | 'runs' | 'run' | 'connections';
  label: string;
  items: { id: string; name: string; type?: string }[];
};
