import { ApEdition, ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';

import { startChat } from '@/features/chat';
import { useChatEnabled } from '@/features/workspace/lib/use-chat-on';
import { flagsHooks } from '@/hooks/flags-hooks';

/*
 * TODO(assistant slice): local shim. Replace with
 *   - `useAssistantAvailable` from `@/features/assistant/use-assistant-available`
 *   - `useAssistantPanel()` from `@/features/assistant/assistant-panel-store`
 *     plus its send / context API (`useAssistantContext`, send with context),
 * then delete this file. Callers only use `useAssistantAvailable`,
 * `assistantBridge.send` and `assistantBridge.ask`.
 */

export function useAssistantAvailable(): boolean {
  const chatEnabled = useChatEnabled();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  return chatEnabled && edition !== ApEdition.COMMUNITY;
}

function send({
  prompt,
  context,
}: {
  prompt: string;
  context?: AssistantContext;
}): void {
  startChat({
    prompt: context ? `${prompt}\n\n${describe(context)}` : prompt,
  });
}

function ask({ context }: { context: AssistantContext }): void {
  startChat({
    prompt: `${t('Help me with these.')}\n\n${describe(context)}`,
  });
}

function describe(context: AssistantContext): string {
  const names = context.items.map((item) => item.name).join(', ');
  return t('Sees: {label} ({names})', { label: context.label, names });
}

export const assistantBridge = { send, ask };

export type AssistantContext = {
  kind: 'automations' | 'runs' | 'run' | 'connections';
  label: string;
  items: { id: string; name: string; type?: string }[];
};
