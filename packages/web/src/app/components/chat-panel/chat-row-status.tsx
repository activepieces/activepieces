import { AgentConversation } from '@activepieces/shared';
import { t } from 'i18next';

import { chatHistoryUtils } from '@/features/chat/lib/chat-history-utils';
import { ConversationIndicatorState } from '@/features/chat/lib/use-conversation-indicators';

export function ChatRowStatus({
  conversation,
  indicator,
}: {
  conversation: AgentConversation;
  indicator: ConversationIndicatorState | null;
}) {
  if (indicator === 'waiting') {
    return (
      <>
        <svg viewBox="0 0 16 16" aria-hidden className="size-4 text-accent-9">
          <circle
            cx="8"
            cy="8"
            r="6.25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <circle cx="8" cy="8" r="2.5" fill="currentColor" />
        </svg>
        <span className="sr-only">{t('Needs your answer')}</span>
      </>
    );
  }
  if (indicator === 'working') {
    return (
      <>
        <svg
          viewBox="0 0 16 16"
          aria-hidden
          className="size-4 animate-spin text-accent-9 motion-reduce:animate-none"
        >
          <circle
            cx="8"
            cy="8"
            r="6.25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            className="text-accent-4 dark:text-accent-6"
          />
          <path
            d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
        <span className="sr-only">{t('Working')}</span>
      </>
    );
  }
  return (
    <time dateTime={conversation.updated}>
      {chatHistoryUtils.shortTime({
        date: chatHistoryUtils.lastActivity(conversation),
        now: new Date(),
      })}
    </time>
  );
}
