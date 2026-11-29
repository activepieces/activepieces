import { ReactNode } from 'react';

import {
  ChatStatus,
  chatStatusUtils,
  LabelledChatStatus,
} from '@/lib/statuses';
import { cn } from '@/lib/utils';

export function ChatStatusIcon({ status, className }: ChatStatusIconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden
      className={cn(
        'size-4 shrink-0',
        ICON_COLOR[status],
        status === ChatStatus.WORKING && 'motion-safe:animate-spin',
        className,
      )}
    >
      <StatusGlyph status={status} />
    </svg>
  );
}

export function ChatStatusText({ status, children }: ChatStatusTextProps) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center gap-1.5',
        children === undefined && 'min-w-17',
      )}
    >
      <ChatStatusIcon status={status} />
      <span className={cn('text-xs leading-5 font-medium', TEXT_COLOR[status])}>
        {children ?? chatStatusUtils.statusLabel(status)}
      </span>
    </span>
  );
}

function StatusGlyph({ status }: { status: ChatStatus }) {
  switch (status) {
    case ChatStatus.WORKING:
      return (
        <>
          <circle
            cx="8"
            cy="8"
            r="6.25"
            fill="none"
            strokeWidth="1.75"
            className="stroke-accent-4"
          />
          <path
            d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </>
      );
    case ChatStatus.NEEDS_YOU:
      return (
        <>
          <circle
            cx="8"
            cy="8"
            r="6.25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <circle cx="8" cy="8" r="2.5" fill="currentColor" />
        </>
      );
    case ChatStatus.FAILED:
      return (
        <>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path
            d="M8 4.6v4.2"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="stroke-on-danger"
          />
          <circle cx="8" cy="11.2" r="1" className="fill-on-danger" />
        </>
      );
    case ChatStatus.INTERRUPTED:
      return (
        <>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <rect
            x="5.5"
            y="5.5"
            width="5"
            height="5"
            rx="1"
            className="fill-gray-1"
          />
        </>
      );
    case ChatStatus.UNREAD:
      return <circle cx="8" cy="8" r="3" fill="currentColor" />;
  }
}

const ICON_COLOR: Record<ChatStatus, string> = {
  [ChatStatus.WORKING]: 'text-accent-10',
  [ChatStatus.NEEDS_YOU]: 'text-accent-10',
  [ChatStatus.FAILED]: 'text-danger-9',
  [ChatStatus.INTERRUPTED]: 'text-gray-9',
  [ChatStatus.UNREAD]: 'text-gray-12',
};

const TEXT_COLOR: Record<LabelledChatStatus, string> = {
  [ChatStatus.WORKING]: 'text-accent-11',
  [ChatStatus.NEEDS_YOU]: 'text-accent-11',
  [ChatStatus.FAILED]: 'text-danger-11',
  [ChatStatus.UNREAD]: 'text-gray-12',
};

type ChatStatusIconProps = {
  status: ChatStatus;
  className?: string;
};

type ChatStatusTextProps = {
  status: LabelledChatStatus;
  children?: ReactNode;
};
