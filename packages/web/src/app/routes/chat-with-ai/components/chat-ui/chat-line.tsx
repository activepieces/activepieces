import { ReactNode } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { cn } from '@/lib/utils';

export function ChatLine({
  icon,
  children,
  tone = 'default',
  wrap = false,
  className,
}: ChatLineProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 gap-2 py-1',
        wrap ? 'items-start' : 'items-center',
        className,
      )}
    >
      {icon && (
        <span
          className={cn(
            'flex size-4 shrink-0 items-center justify-center',
            wrap && 'mt-0.5',
          )}
        >
          {icon}
        </span>
      )}
      {wrap ? (
        <span className={cn('min-w-0 break-words text-sm', TONE_CLASS[tone])}>
          {children}
        </span>
      ) : (
        <TruncatedText
          text={children}
          className={cn('min-w-0 truncate text-sm', TONE_CLASS[tone])}
        />
      )}
    </div>
  );
}

function TruncatedText({
  text,
  className,
}: {
  text: ReactNode;
  className: string;
}) {
  if (typeof text !== 'string') {
    return <span className={className}>{text}</span>;
  }
  return (
    <TextWithTooltip tooltipMessage={text}>
      <span className={className}>{text}</span>
    </TextWithTooltip>
  );
}

const TONE_CLASS: Record<ChatLineTone, string> = {
  default: 'text-gray-12',
  muted: 'text-gray-11',
};

type ChatLineTone = 'default' | 'muted';

type ChatLineProps = {
  icon?: ReactNode;
  children: ReactNode;
  tone?: ChatLineTone;
  wrap?: boolean;
  className?: string;
};
