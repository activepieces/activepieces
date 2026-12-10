import { t } from 'i18next';

import { chatPanelUtils } from '@/features/workspace/lib/chat-panel-open';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';

import { ChatComposer, ComposerHandle } from './chat-composer';

export function StartChatComposer({
  ref,
  placeholder,
  autoFocus,
  toPrompt,
}: {
  ref?: React.Ref<ComposerHandle>;
  placeholder?: string;
  autoFocus?: boolean;
  toPrompt?: (text: string) => string;
}) {
  const chatOn = useChatOn();
  if (!chatOn) return null;
  return (
    <ChatComposer
      ref={ref}
      isStreaming={false}
      autoFocus={autoFocus}
      placeholder={placeholder ?? t('Ask, build, or run a task...')}
      onSend={async (text, files) => {
        startChat({ prompt: toPrompt ? toPrompt(text) : text, files });
        return true;
      }}
    />
  );
}

export function startChat({
  prompt,
  files,
}: {
  prompt: string;
  files?: File[];
}): void {
  chatPanelUtils.startChatWith({ prompt, files });
}
