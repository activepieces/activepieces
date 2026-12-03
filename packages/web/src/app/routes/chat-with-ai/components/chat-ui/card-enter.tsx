import { motion, useReducedMotion } from 'motion/react';
import { ReactNode } from 'react';

import { MOTION } from '@/features/workspace/lib/chat-layout';

export function CardEnter({ animate = true, children }: CardEnterProps) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={
        animate
          ? { opacity: 0, y: reduced ? 0 : 4, scale: reduced ? 1 : 0.98 }
          : false
      }
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
    >
      {children}
    </motion.div>
  );
}

type CardEnterProps = {
  animate?: boolean;
  children: ReactNode;
};
