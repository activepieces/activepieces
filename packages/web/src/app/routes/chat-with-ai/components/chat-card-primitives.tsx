import { t } from 'i18next';
import { motion } from 'motion/react';
import { ReactNode } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { cn } from '@/lib/utils';

import { AnswerPair } from '../lib/message-parsers';

export function AnsweredQuestionsCard({ pairs }: AnsweredQuestionsCardProps) {
  if (pairs.length === 0) return null;

  return (
    <motion.div
      className="flex justify-end my-2"
      initial={{ opacity: 0, x: 8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
    >
      <div className="max-w-[80%] bg-gray-3 rounded-xl rounded-br-md px-4 py-3 space-y-3">
        {pairs.map((pair, i) => (
          <div key={i} className="space-y-0.5">
            <p className="text-sm font-semibold">
              {t('Q{number}. {question}', {
                number: i + 1,
                question: pair.question,
              })}
            </p>
            <p className="text-sm">
              {t('→ {answer}', { answer: pair.answer })}
            </p>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

export function ChatCardSkeleton({ rows = 3 }: ChatCardSkeletonProps) {
  return (
    <ChatCard>
      <Skeleton className="h-5 w-2/3" />
      <div className="mt-4 space-y-0.5">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-2">
            <Skeleton className="size-7 shrink-0 rounded-md" />
            <Skeleton className="h-4 w-32" />
          </div>
        ))}
      </div>
    </ChatCard>
  );
}

export function ChatCard({ children, className }: ChatCardProps) {
  return (
    <motion.div
      className={cn(
        'rounded-xl border border-gray-6/60 bg-panel p-4 shadow-lg backdrop-blur-sm transition-colors duration-(--dur-micro) ease-[ease]',
        className,
      )}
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
      {children}
    </motion.div>
  );
}

type AnsweredQuestionsCardProps = {
  pairs: AnswerPair[];
};

type ChatCardSkeletonProps = {
  rows?: number;
};

type ChatCardProps = {
  children: ReactNode;
  className?: string;
};
