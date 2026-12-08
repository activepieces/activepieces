import { t } from 'i18next';
import { LucideIcon, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { ReactNode } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { focusRing } from '@/features/chat/lib/focus-ring';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { cn } from '@/lib/utils';

export function NoteStrip({
  icon: Icon,
  tone = 'info',
  children,
  secondary,
  trailing,
  dismissLabel,
  onDismiss,
}: NoteStripProps) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className="flex min-h-9 w-full min-w-0 shrink-0 items-center gap-2 rounded-xl bg-gray-3 py-2.25 pr-2 pl-4.5"
      {...noteStripMotion(reduced)}
    >
      <Icon
        aria-hidden
        className={cn(
          'size-3.5 shrink-0',
          tone === 'warning' ? 'text-warning-11' : 'text-gray-10',
        )}
      />
      <TextWithTooltip tooltipMessage={children}>
        <span className="min-w-0 flex-1 truncate text-sm leading-4.5 text-gray-12">
          {children}
        </span>
      </TextWithTooltip>
      {secondary !== undefined && (
        <span className="shrink-0 text-xs leading-4 text-gray-11">
          {secondary}
        </span>
      )}
      {trailing}
      {onDismiss !== undefined && (
        <button
          type="button"
          aria-label={dismissLabel ?? t('Cancel')}
          onClick={onDismiss}
          className={cn(
            'flex size-6 shrink-0 items-center justify-center rounded-md text-gray-10 transition-colors duration-(--dur-micro) ease-[ease] hover:text-gray-12',
            focusRing,
          )}
        >
          <X className="size-3" />
        </button>
      )}
    </motion.div>
  );
}

export function NoteStripButton({
  onClick,
  children,
  disabledReason,
}: {
  onClick: () => void;
  children: ReactNode;
  disabledReason?: string;
}) {
  const disabled = disabledReason !== undefined;
  const button = (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      aria-disabled={disabled}
      className={cn(
        'h-6.5 shrink-0 rounded-lg border border-gray-6 bg-panel px-2.5 text-xs transition-colors duration-(--dur-micro) ease-[ease]',
        disabled
          ? 'cursor-default text-gray-9'
          : 'text-gray-12 hover:bg-gray-2',
        focusRing,
      )}
    >
      {children}
    </button>
  );
  if (!disabled) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{disabledReason}</TooltipContent>
    </Tooltip>
  );
}

export function noteStripMotion(reduced: boolean | null) {
  const rise = reduced ? 0 : NOTE_RISE_PX;
  return {
    initial: { opacity: 0, y: rise },
    animate: {
      opacity: 1,
      y: 0,
      transition: { duration: MOTION.base, ease: MOTION.easeOut },
    },
    exit: {
      opacity: 0,
      y: rise,
      transition: { duration: MOTION.fast, ease: MOTION.easeOut },
    },
  };
}

const NOTE_RISE_PX = 4;

type NoteStripProps = {
  icon: LucideIcon;
  tone?: 'info' | 'warning';
  children: string;
  secondary?: string;
  trailing?: ReactNode;
  dismissLabel?: string;
  onDismiss?: () => void;
};
