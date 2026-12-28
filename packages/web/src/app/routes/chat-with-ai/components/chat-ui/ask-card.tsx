import { motion } from 'motion/react';
import { FocusEvent, KeyboardEvent, ReactNode } from 'react';

import { MOTION } from '@/features/workspace/lib/chat-layout';

import { StatusCard } from './status-card';

export function AskCard({
  children,
  onKeyDown,
  onKeyDownCapture,
  onBlurCapture,
}: AskCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
      onKeyDown={onKeyDown}
      onKeyDownCapture={onKeyDownCapture}
      onBlurCapture={onBlurCapture}
    >
      <StatusCard className="chat-question-gradient-border border-0 shadow-glow-primary motion-safe:animate-none">
        {children}
      </StatusCard>
    </motion.div>
  );
}

type AskCardProps = {
  children: ReactNode;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  onKeyDownCapture?: (e: KeyboardEvent<HTMLDivElement>) => void;
  onBlurCapture?: (e: FocusEvent<HTMLDivElement>) => void;
};
