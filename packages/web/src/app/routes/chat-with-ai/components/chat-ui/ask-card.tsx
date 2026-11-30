import { motion } from 'motion/react';
import { ReactNode } from 'react';

import { MOTION } from '@/features/workspace/lib/chat-layout';

import { StatusCard } from './status-card';

export function AskCard({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{
        opacity: 0,
        y: 4,
        scale: 0.98,
        transition: { duration: MOTION.fast, ease: MOTION.easeOut },
      }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
    >
      <StatusCard className="chat-question-gradient-border border-0 motion-safe:animate-none">
        {children}
      </StatusCard>
    </motion.div>
  );
}
