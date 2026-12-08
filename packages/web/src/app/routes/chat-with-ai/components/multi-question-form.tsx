import { t } from 'i18next';
import { Check, Pencil } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  forwardRef,
  KeyboardEvent,
  useCallback,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import { Input } from '@/components/ui/input';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { cn } from '@/lib/utils';

import { MultiQuestion } from '../lib/message-parsers';

import { CardFooter } from './chat-ui/card-footer';
import { ChoiceRow } from './chat-ui/choice-row';
import { StatusCard } from './chat-ui/status-card';
import { OptionIcon } from './question-inputs/question-icon';
import { RichQuestionInput } from './question-inputs/rich-question-input';

const MAX_ICON_GRID_LABEL = 24;
const FOCUS_TARGETS = [
  '[role="radio"][tabindex="0"],[role="checkbox"][tabindex="0"],[aria-pressed="true"]',
  '[role="gridcell"][aria-selected="true"] button,[role="gridcell"][data-today="true"] button',
  'input:not(:disabled),button:not(:disabled),[role="slider"]',
];

const stepVariants = {
  enter: (direction: number) => ({ opacity: 0, x: 8 * direction }),
  center: {
    opacity: 1,
    x: 0,
    transition: { duration: MOTION.base, ease: MOTION.easeOut },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: -8 * direction,
    transition: { duration: MOTION.fast, ease: MOTION.easeOut },
  }),
};

export const MultiQuestionForm = forwardRef<
  QuestionFormHandle,
  MultiQuestionFormProps
>(function MultiQuestionForm(
  { questions, onSubmit, onDismiss, blockedReason },
  ref,
) {
  const blocked = blockedReason !== undefined;
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [values, setValues] = useState<Record<number, unknown>>({});
  const [submitted, setSubmitted] = useState(false);
  const changingStep = useRef(false);
  const focusedStep = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();
  const fieldId = useId();
  const titleId = useId();
  const metaId = useId();

  const q = questions[step];
  const isLastStep = step === questions.length - 1;
  const currentAnswer = answers[step]?.trim() ?? '';

  const setRichAnswer = useCallback(
    (next: { display: string; value: unknown }) => {
      setAnswers((prev) => ({ ...prev, [step]: next.display }));
      setValues((prev) => ({ ...prev, [step]: next.value }));
    },
    [step],
  );

  const onStepBody = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return;
      changingStep.current = false;
      if (focusedStep.current === step) return;
      focusedStep.current = step;
      if (el.contains(document.activeElement) || chatDom.composerFocused()) {
        return;
      }
      const target = FOCUS_TARGETS.map((s) =>
        el.querySelector<HTMLElement>(s),
      ).find(Boolean);
      if (!target) return;
      target.dataset.quiet = '';
      target.focus({ preventScroll: true });
    },
    [step],
  );

  function finish(final: Record<number, string>): boolean {
    if (submitted) return false;
    const lines = questions
      .map((qq, i) => {
        const a = final[i]?.trim();
        return a ? `- **${qq.question}** ${a}` : null;
      })
      .filter((l): l is string => l !== null);
    if (lines.length === 0) {
      onDismiss?.();
      return true;
    }
    if (blocked) return false;
    setSubmitted(true);
    onSubmit(lines.join('\n'));
    return true;
  }

  function goTo(next: number) {
    if (changingStep.current) return;
    changingStep.current = true;
    setDirection(next > step ? 1 : -1);
    setStep(next);
  }

  function advance(final: Record<number, string>) {
    if (changingStep.current) return;
    if (isLastStep) finish(final);
    else goTo(step + 1);
  }

  function pick(label: string) {
    if (changingStep.current) return;
    const final = { ...answers, [step]: label };
    setAnswers(final);
    advance(final);
  }

  function toggle(label: string) {
    const picked = Array.isArray(values[step])
      ? (values[step] as string[])
      : [];
    const next = picked.includes(label)
      ? picked.filter((l) => l !== label)
      : [...picked, label];
    setValues((prev) => ({ ...prev, [step]: next }));
    setAnswers((prev) => ({ ...prev, [step]: next.join(', ') }));
  }

  function handleNext() {
    if (!currentAnswer) return;
    advance(answers);
  }

  function handleSkip() {
    if (changingStep.current || (blocked && isLastStep)) return;
    const rest = Object.fromEntries(
      Object.entries(answers).filter(([key]) => Number(key) !== step),
    );
    setAnswers(rest);
    setValues((prev) => ({ ...prev, [step]: undefined }));
    if (isLastStep) finish(rest);
    else goTo(step + 1);
  }

  useImperativeHandle(ref, () => ({
    answerWith: (text: string) => finish({ ...answers, [step]: text.trim() }),
  }));

  if (submitted) {
    return (
      <motion.div
        className="my-3 flex items-center gap-2 text-sm text-gray-11"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      >
        <Check className="size-4 text-success-11" />
        <span>{t('Answers submitted')}</span>
      </motion.div>
    );
  }

  if (!q) return null;

  const pickedCount = Array.isArray(values[step])
    ? (values[step] as unknown[]).length
    : 0;
  const meta = [
    questions.length > 1
      ? t('Question {current} of {total}', {
          current: step + 1,
          total: questions.length,
        })
      : null,
    q.type === 'choice'
      ? t('Pick one')
      : q.type === 'multi_choice'
      ? t('Pick any')
      : null,
  ]
    .filter((part) => part !== null)
    .join(' · ');
  const showPrimary = q.type !== 'choice';
  const primaryLabel = !isLastStep
    ? t('Next')
    : pickedCount > 0
    ? t('Send {n}', { n: pickedCount })
    : t('Send');
  const primaryEnabled = currentAnswer !== '' && !(blocked && isLastStep);

  return (
    <motion.div
      initial={{ opacity: 0, y: 4, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
      onBlurCapture={(e) => delete e.target.dataset.quiet}
      onKeyDownCapture={(e) => {
        delete (e.target as HTMLElement).dataset.quiet;
        if (e.key !== 'Enter' || !e.repeat) return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        const target = e.target as HTMLElement;
        if (
          e.key !== 'Enter' ||
          e.defaultPrevented ||
          e.nativeEvent.isComposing ||
          target.closest('button') ||
          !showPrimary ||
          !primaryEnabled
        ) {
          return;
        }
        e.preventDefault();
        handleNext();
      }}
    >
      <StatusCard className="chat-question-gradient-border border-0 shadow-glow-primary motion-safe:animate-none">
        <AnimatePresence
          mode="wait"
          initial={false}
          custom={reduceMotion ? 0 : direction}
        >
          <motion.div
            key={step}
            ref={onStepBody}
            className="flex flex-col gap-3"
            custom={reduceMotion ? 0 : direction}
            variants={stepVariants}
            initial="enter"
            animate="center"
            exit="exit"
          >
            <div className="flex flex-col">
              <div id={titleId} className="text-sm font-medium text-gray-12">
                {q.question}
              </div>
              {meta && (
                <div id={metaId} className="text-[13px] leading-5 text-gray-11">
                  {meta}
                </div>
              )}
            </div>
            {q.type === 'choice' || q.type === 'multi_choice' ? (
              <ChoiceBody
                question={q}
                labelId={titleId}
                describedBy={meta ? metaId : undefined}
                answer={answers[step]}
                picked={
                  Array.isArray(values[step]) ? (values[step] as string[]) : []
                }
                onPick={q.type === 'choice' ? pick : toggle}
              />
            ) : (
              <RichQuestionInput
                question={q}
                fieldId={fieldId}
                displayValue={answers[step] ?? ''}
                value={values[step]}
                onChange={setRichAnswer}
              />
            )}
          </motion.div>
        </AnimatePresence>
        {blocked && (
          <p className="text-xs text-gray-11">{blockedReason}</p>
        )}
        <CardFooter
          leading={{
            label: t('Skip'),
            onClick: handleSkip,
            disabled: blocked && isLastStep,
          }}
          onBack={step > 0 ? () => goTo(step - 1) : undefined}
          primary={
            showPrimary
              ? {
                  label: primaryLabel,
                  onClick: handleNext,
                  disabled: !primaryEnabled,
                }
              : undefined
          }
        />
      </StatusCard>
    </motion.div>
  );
});

function ChoiceBody({
  question,
  labelId,
  describedBy,
  answer,
  picked,
  onPick,
}: ChoiceBodyProps) {
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const options = question.options;
  const multi = question.type === 'multi_choice';
  const isSelected = (label: string) =>
    multi ? picked.includes(label) : answer === label;
  const tabStop = Math.max(
    options.findIndex((o) => isSelected(o.label)),
    0,
  );
  const hasLogos = options.some((o) => !!o.icon || !!o.piece);
  const useIconGrid =
    !multi &&
    options.length >= 3 &&
    options.every(
      (o) => (!!o.icon || !!o.piece) && o.label.length <= MAX_ICON_GRID_LABEL,
    );

  function register(index: number) {
    return (el: HTMLElement | null) => {
      itemRefs.current[index] = el;
    };
  }

  function move(index: number, delta: number) {
    itemRefs.current[
      (index + delta + options.length) % options.length
    ]?.focus();
  }

  function handleItemKeyDown(index: number, e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      move(index, 1);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      move(index, -1);
    } else if (e.key === ' ' || (e.key === 'Enter' && !multi)) {
      e.preventDefault();
      onPick(options[index].label);
    }
  }

  return (
    <div
      role={multi ? 'group' : 'radiogroup'}
      aria-labelledby={labelId}
      aria-describedby={describedBy}
      className="flex flex-col gap-1"
    >
      {useIconGrid ? (
        <div className="mb-1 grid grid-cols-2 gap-2 @xs/chat:grid-cols-3">
          {options.map((option, i) => {
            const selected = isSelected(option.label);
            return (
              <button
                key={option.label}
                ref={register(i)}
                type="button"
                tabIndex={i === tabStop ? 0 : -1}
                onClick={() => onPick(option.label)}
                onKeyDown={(e) => handleItemKeyDown(i, e)}
                aria-pressed={selected}
                className={cn(
                  'flex flex-col items-center gap-2 rounded-xl border border-gray-6/60 px-3 py-4 text-center text-sm transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3',
                  selected && 'border-accent-7 bg-accent-3 hover:bg-accent-4',
                )}
              >
                <OptionIcon
                  piece={option.piece}
                  icon={option.icon}
                  selected={selected}
                  variant="grid"
                />
                <span className="leading-snug">{option.label}</span>
              </button>
            );
          })}
        </div>
      ) : (
        options.map((option, i) => (
          <ChoiceRow
            key={option.label}
            ref={register(i)}
            kind={multi ? 'check' : 'radio'}
            selected={isSelected(option.label)}
            label={option.label}
            description={option.description}
            leading={
              hasLogos ? (
                <span aria-hidden className="flex size-4 shrink-0">
                  {(option.piece || option.icon) && (
                    <OptionIcon
                      piece={option.piece}
                      icon={option.icon}
                      variant="row"
                    />
                  )}
                </span>
              ) : undefined
            }
            tabIndex={i === tabStop ? 0 : -1}
            onSelect={() => onPick(option.label)}
            onKeyDown={(e) => handleItemKeyDown(i, e)}
          />
        ))
      )}
      {!multi && question.allowCustom !== false && (
        <FreeTextRow leadingSlot={hasLogos} onSubmit={onPick} />
      )}
    </div>
  );
}

function FreeTextRow({
  leadingSlot,
  onSubmit,
}: {
  leadingSlot: boolean;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState('');
  return (
    <label className="flex min-h-11 cursor-text items-center gap-3 rounded-lg px-3 py-2.75 text-sm transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-within:bg-gray-3">
      <Pencil aria-hidden className="size-4 shrink-0 text-gray-11" />
      {leadingSlot && <span aria-hidden className="size-4 shrink-0" />}
      <Input
        value={text}
        enterKeyHint="send"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          e.preventDefault();
          if (text.trim()) onSubmit(text.trim());
        }}
        placeholder={t('Type your answer...')}
        aria-label={t('Type your answer...')}
        className="h-5 flex-1 border-0 bg-transparent p-0 text-sm text-gray-12 shadow-none placeholder:text-gray-9 focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
      />
    </label>
  );
}

export type QuestionFormHandle = {
  answerWith: (text: string) => boolean;
};

type MultiQuestionFormProps = {
  questions: MultiQuestion[];
  onSubmit: (text: string) => void;
  onDismiss?: () => void;
  blockedReason?: string;
};

type ChoiceBodyProps = {
  question: Extract<MultiQuestion, { type: 'choice' | 'multi_choice' }>;
  labelId: string;
  describedBy?: string;
  answer: string | undefined;
  picked: string[];
  onPick: (label: string) => void;
};
