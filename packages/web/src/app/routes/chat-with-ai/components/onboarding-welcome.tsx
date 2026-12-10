import { t } from 'i18next';
import { motion } from 'motion/react';

import { MOTION } from '@/features/workspace/lib/chat-layout';

import { OnboardingJourneyPattern } from './onboarding-journey-pattern';

export function OnboardingWelcome() {
  return (
    <div className="flex min-h-full flex-col pb-7">
      <div className="relative min-h-[7rem] flex-1">
        <OnboardingJourneyPattern />
      </div>
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
        <div className="flex flex-col items-start gap-4">
          <motion.h1
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
            className="text-balance text-2xl font-semibold tracking-tight text-gray-12"
          >
            {t('Who am I teaming up with?')}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: MOTION.base,
              ease: MOTION.easeOut,
              delay: STAGGER_S,
            }}
            className="max-w-xl text-base leading-relaxed text-gray-12"
          >
            {t(
              "I'm your AI teammate — research, emails, whole automations, run end to end. Tell me who you are and I'll line up examples built just for you.",
            )}
          </motion.p>
        </div>
      </div>
    </div>
  );
}

const STAGGER_S = 0.03;
