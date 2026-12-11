import { t } from 'i18next';

import { assistantActions } from '@/features/assistant/assistant-actions';
import { ChatComposer, ComposerHandle } from '@/features/chat';

export function InlinePrompt({ ref }: { ref?: React.Ref<ComposerHandle> }) {
  return (
    <div className="w-full max-w-(--container-chat-md) px-4">
      <ChatComposer
        ref={ref}
        isStreaming={false}
        placeholder={t('Describe what should run for you, in your own words')}
        onSend={async (text) => {
          assistantActions.ask({ prompt: text });
          return true;
        }}
      />
    </div>
  );
}
