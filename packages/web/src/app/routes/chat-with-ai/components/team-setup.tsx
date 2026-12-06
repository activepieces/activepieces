import { t } from 'i18next';
import { ArrowRight, ArrowUp, Sparkles } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { ReactNode, useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { chatTeamUtils, useChatTeam } from '@/features/chat/lib/chat-team';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { userHooks } from '@/hooks/user-hooks';
import { isEditableTarget } from '@/lib/dom-utils';

import { TeamIcon } from './team-icon';

export function TeamSetup() {
  const saved = useChatTeam();
  const { data: user } = userHooks.useCurrentUser();
  const [teamId, setTeamId] = useState<string | null>(null);
  const team = chatTeamUtils.find(teamId);
  const teams = chatTeamUtils.teams();
  const firstName = user?.firstName ?? '';

  useEffect(() => {
    if (team) return;
    const pickByNumber = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target) || event.metaKey || event.ctrlKey) {
        return;
      }
      const option = chatTeamUtils.teams()[Number(event.key) - 1];
      if (!option) return;
      event.preventDefault();
      setTeamId(option.id);
    };
    window.addEventListener('keydown', pickByNumber);
    return () => window.removeEventListener('keydown', pickByNumber);
  }, [team]);

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col px-3 @chat-sm/chat:px-6">
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-5 overflow-y-auto pt-8 pb-5">
        <AssistantMessage>
          <p>
            {firstName
              ? t("Hi {name}, I'm your AI teammate.", { name: firstName })
              : t("Hi, I'm your AI teammate.")}{' '}
            {t('I research, write and run whole automations across your apps.')}
          </p>
          <p>
            {t('Two quick questions so I can line up the right work for you.')}
          </p>
        </AssistantMessage>
        {team && (
          <>
            <UserMessage>{team.label}</UserMessage>
            <AssistantMessage delay={0.25}>
              <p>
                {t('Got it, {team}. And where do you work?', {
                  team: team.label,
                })}
              </p>
            </AssistantMessage>
          </>
        )}
      </div>

      <div className="pb-[max(1rem,env(safe-area-inset-bottom))]">
        {team ? (
          <CompanyQuestion
            initial={saved.company}
            onAnswer={(company) => saved.complete({ teamId: team.id, company })}
            onBack={() => setTeamId(null)}
          />
        ) : (
          <QuestionCard
            step={1}
            question={t('Which team are you on?')}
            onSkip={saved.skip}
          >
            <div className="flex flex-col p-1.5">
              {teams.map((option, index) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setTeamId(option.id)}
                  className="group/option flex h-10 items-center gap-3 rounded-lg px-2.5 text-left text-sm text-gray-12 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-visible:bg-gray-3 focus-visible:outline-none"
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-md border text-xs text-gray-11">
                    {index + 1}
                  </span>
                  <TeamIcon
                    teamId={option.id}
                    className="size-4 text-gray-11"
                  />
                  <span className="flex-1">{option.label}</span>
                  <ArrowRight className="size-4 text-gray-11 opacity-0 transition-opacity duration-(--dur-micro) group-hover/option:opacity-100 group-focus-visible/option:opacity-100" />
                </button>
              ))}
            </div>
          </QuestionCard>
        )}
      </div>
    </div>
  );
}

function CompanyQuestion({
  initial,
  onAnswer,
  onBack,
}: {
  initial: string;
  onAnswer: (company: string) => void;
  onBack: () => void;
}) {
  const [company, setCompany] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <QuestionCard
      step={2}
      question={t('Where do you work?')}
      onSkip={() => onAnswer('')}
      onBack={onBack}
    >
      <div className="flex items-center gap-2 p-2 pl-4">
        <input
          ref={inputRef}
          value={company}
          onChange={(event) => setCompany(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onAnswer(company);
          }}
          placeholder={t('Company name or website')}
          aria-label={t('Your company')}
          autoComplete="organization"
          className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-gray-11"
        />
        <Button
          size="icon-sm"
          aria-label={t('Send')}
          disabled={company.trim().length === 0}
          onClick={() => onAnswer(company)}
          className="rounded-full"
        >
          <ArrowUp className="size-4" />
        </Button>
      </div>
    </QuestionCard>
  );
}

function QuestionCard({
  step,
  question,
  onSkip,
  onBack,
  children,
}: {
  step: number;
  question: string;
  onSkip: () => void;
  onBack?: () => void;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      key={step}
      initial={{ opacity: 0, y: reduced ? 0 : 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
      className="overflow-hidden rounded-2xl border bg-panel shadow-md"
    >
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <span className="shrink-0 text-xs text-gray-11">
          {t('{step} of {total}', { step, total: TOTAL_STEPS })}
        </span>
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-gray-12">
          {question}
        </p>
        {onBack && (
          <Button variant="ghost" size="sm" onClick={onBack}>
            {t('Back')}
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={onSkip}>
          {t('Skip')}
        </Button>
      </div>
      {children}
    </motion.div>
  );
}

function AssistantMessage({
  delay = 0,
  children,
}: {
  delay?: number;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={{ opacity: 0, y: reduced ? 0 : 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut, delay }}
      className="flex items-start gap-3"
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-3 text-accent-11">
        <Sparkles className="size-4" />
      </span>
      <div className="flex max-w-xl flex-col gap-2 pt-0.5 text-base text-gray-12">
        {children}
      </div>
    </motion.div>
  );
}

function UserMessage({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
      className="flex justify-end"
    >
      <div className="rounded-xl rounded-br-md bg-gray-3 px-2.5 py-1 text-sm">
        {children}
      </div>
    </motion.div>
  );
}

const TOTAL_STEPS = 2;
