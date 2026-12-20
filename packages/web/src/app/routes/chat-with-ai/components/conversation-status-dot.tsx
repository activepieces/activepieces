import { TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ConversationIndicatorState } from '@/features/chat/lib/use-conversation-indicators';
import {
  ChatStatus,
  chatStatusUtils,
  LabelledChatStatus,
} from '@/lib/statuses';

import { ChatStatusIcon } from './chat-ui/chat-status';
import { DelayedTooltip } from './delayed-tooltip';

export function ConversationStatusDot({
  state,
}: {
  state: ConversationIndicatorState;
}) {
  const status = STATUS_OF[state];
  const label = chatStatusUtils.statusLabel(status);
  return (
    <DelayedTooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={label}
          className="flex size-4 items-center justify-center"
        >
          <ChatStatusIcon status={status} />
        </span>
      </TooltipTrigger>
      <TooltipContent
        side="right"
        align="center"
        className="pointer-events-none"
      >
        {label}
      </TooltipContent>
    </DelayedTooltip>
  );
}

const STATUS_OF: Record<ConversationIndicatorState, LabelledChatStatus> = {
  working: ChatStatus.WORKING,
  waiting: ChatStatus.NEEDS_YOU,
  unread: ChatStatus.UNREAD,
};
