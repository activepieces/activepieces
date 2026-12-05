import { t } from 'i18next';
import { Check, Pencil } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Fragment, useCallback, useId, useRef, useState } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { cn } from '@/lib/utils';

import { MultiQuestion } from '../lib/message-parsers';

import { CardFooter } from './chat-ui/card-footer';
import { InteractiveCardShell } from './interactive-card-shell';
import { OptionIcon } from './question-inputs/question-icon';
import { RichQuestionInput } from './question-inputs/rich-question-input';

const MAX_ICON_GRID_LABEL = 24;
const FOCUS_TARGETS = [
  '[aria-checked="true"],[aria-pressed="true"],[role="gridcell"][aria-selected="true"] button',
  '[role="gridcell"][data-today="true"] button',
  'input:not(:disabled),button:not(:disabled),[role="radio"],[role="slider"],[tabindex]:not([tabindex="-1"])',
];

function isChoiceQuestion(
  q: MultiQuestion,
): q is Extract<MultiQuestion, { type: 'choice' }> {
  return q.type === 'choice';
}

export function MultiQuestionForm({
  questions,
  onSubmit,
  onDismiss,
  blockedReason,
}: {
  questions: MultiQuestion[];
  onSubmit: (text: string) => void;
  onDismiss?: () => void;
  blockedReason?: string;
}) {
  const disabled = blockedReason !== undefined;
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [defaulted, setDefaulted] = useState<Record<number, boolean>>({});
  const [answerValues, setAnswerValues] = useState<Record<number, unknown>>({});
  const [submitted, setSubmitted] = useState(false);
  const [focusedRow, setFocusedRow] = useState<number | 'custom' | null>(null);
  const [hoveredRow, setHoveredRow] = useState<number | 'custom' | null>(null);
  const fieldId = useId();
  const stepReadyRef = useRef(true);
  const firstOptionRef = useRef<HTMLDivElement | null>(null);
  const lastOptionRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<(HTMLDivElement | null)[]>([]);
  const customAnswerInputRef = useRef<HTMLInputElement>(null);

  const isLastStep = currentStep === questions.length - 1;
  const currentAnswer = answers[currentStep]?.trim() ?? '';

  function setAnswer(value: string) {
    setAnswers((prev) => ({ ...prev, [currentStep]: value }));
  }

  const setRichAnswer = useCallback(
    (next: { display: string; value: unknown }) => {
      setAnswers((prev) => ({ ...prev, [currentStep]: next.display }));
      setAnswerValues((prev) => ({ ...prev, [currentStep]: next.value }));
      setDefaulted((prev) => ({ ...prev, [currentStep]: false }));
    },
    [currentStep],
  );

  const setDefaultAnswer = useCallback(
    (next: { display: string; value: unknown }) => {
      setAnswers((prev) => ({ ...prev, [currentStep]: next.display }));
      setAnswerValues((prev) => ({ ...prev, [currentStep]: next.value }));
      setDefaulted((prev) => ({ ...prev, [currentStep]: true }));
    },
    [currentStep],
  );

  const focusedStepRef = useRef<number | null>(null);
  const focusStepBody = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return;
      stepReadyRef.current = true;
      if (focusedStepRef.current === currentStep) return;
      focusedStepRef.current = currentStep;
      if (el.contains(document.activeElement)) return;
      if (chatDom.composerFocused()) return;
      const target = FOCUS_TARGETS.map((s) => el.querySelector<HTMLElement>(s));
      target.find(Boolean)?.focus({ preventScroll: true });
    },
    [currentStep],
  );

  function buildRecap(finalAnswers: Record<number, string>): string[] {
    return questions
      .map((qq, i) => {
        const a = finalAnswers[i]?.trim();
        return a ? `- **${qq.question}** ${a}` : null;
      })
      .filter((l): l is string => l !== null);
  }

  function handleNext(overrideValue?: string) {
    if (!stepReadyRef.current) return;
    const value = (overrideValue ?? currentAnswer).trim();
    if (!value) return;
    setDefaulted((prev) => ({ ...prev, [currentStep]: false }));
    if (overrideValue !== undefined) {
      setAnswers((prev) => ({ ...prev, [currentStep]: overrideValue }));
    }
    if (isLastStep) {
      if (submitted || disabled) return;
      const finalAnswers =
        overrideValue !== undefined
          ? { ...answers, [currentStep]: overrideValue }
          : answers;
      setSubmitted(true);
      onSubmit(buildRecap(finalAnswers).join('\n'));
    } else {
      stepReadyRef.current = false;
      setCurrentStep(currentStep + 1);
    }
  }

  function handleSkip() {
    if (submitted || disabled) return;
    const answeredSoFar = Object.fromEntries(
      Object.entries(answers).filter(([key]) => !defaulted[Number(key)]),
    );
    const lines = buildRecap(answeredSoFar);
    if (lines.length === 0) {
      onDismiss?.();
      return;
    }
    setSubmitted(true);
    onSubmit(lines.join('\n'));
  }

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

  const q = questions[currentStep];
  if (!q) return null;

  return (
    <InteractiveCardShell
      onDismiss={() => onDismiss?.()}
      title={
        <AnimatePresence mode="wait">
          <motion.div
            key={`q-${currentStep}`}
            initial={{ opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{
              opacity: 0,
              x: -8,
              transition: { duration: MOTION.fast, ease: MOTION.easeOut },
            }}
            transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
          >
            <Label
              htmlFor={fieldId}
              className="block text-base font-semibold leading-snug text-gray-12"
            >
              {q.question}
            </Label>
          </motion.div>
        </AnimatePresence>
      }
      headerExtra={
        <span className="px-1 text-[13px] leading-5 tabular-nums text-gray-11">
          {t('{current} of {total}', {
            current: currentStep + 1,
            total: questions.length,
          })}
        </span>
      }
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={`opts-${currentStep}`}
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{
            opacity: 0,
            x: -8,
            transition: { duration: MOTION.fast, ease: MOTION.easeOut },
          }}
          transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
        >
          <div ref={focusStepBody}>
            {isChoiceQuestion(q) ? (
              <ChoiceBody
                question={q}
                fieldId={fieldId}
                answer={answers[currentStep]}
                focusedRow={focusedRow}
                hoveredRow={hoveredRow}
                setFocusedRow={setFocusedRow}
                setHoveredRow={setHoveredRow}
                setAnswer={setAnswer}
                onPick={handleNext}
                firstOptionRef={firstOptionRef}
                lastOptionRef={lastOptionRef}
                optionRefs={optionRefs}
                customAnswerInputRef={customAnswerInputRef}
              />
            ) : (
              <RichQuestionInput
                question={q}
                fieldId={fieldId}
                displayValue={answers[currentStep] ?? ''}
                value={answerValues[currentStep]}
                onChange={setRichAnswer}
                onDefault={setDefaultAnswer}
              />
            )}
          </div>
        </motion.div>
      </AnimatePresence>
      {disabled && (
        <p aria-hidden className="mt-3 text-xs text-gray-11">
          {blockedReason}
        </p>
      )}
      <div className="mt-3">
        <CardFooter
          leading={{
            label: t('Skip'),
            onClick: handleSkip,
            disabled,
            disabledReason: blockedReason,
          }}
          onBack={
            currentStep > 0
              ? () => {
                  stepReadyRef.current = false;
                  setCurrentStep(currentStep - 1);
                }
              : undefined
          }
          primary={{
            label: isLastStep ? t('Send') : t('Next'),
            onClick: () => handleNext(),
            disabled: !currentAnswer || (isLastStep && disabled),
          }}
        />
      </div>
    </InteractiveCardShell>
  );
}

function ChoiceBody({
  question,
  fieldId,
  answer,
  focusedRow,
  hoveredRow,
  setFocusedRow,
  setHoveredRow,
  setAnswer,
  onPick,
  firstOptionRef,
  lastOptionRef,
  optionRefs,
  customAnswerInputRef,
}: {
  question: Extract<MultiQuestion, { type: 'choice' }>;
  fieldId: string;
  answer: string | undefined;
  focusedRow: number | 'custom' | null;
  hoveredRow: number | 'custom' | null;
  setFocusedRow: React.Dispatch<React.SetStateAction<number | 'custom' | null>>;
  setHoveredRow: React.Dispatch<React.SetStateAction<number | 'custom' | null>>;
  setAnswer: (value: string) => void;
  onPick: (value: string) => void;
  firstOptionRef: React.MutableRefObject<HTMLDivElement | null>;
  lastOptionRef: React.MutableRefObject<HTMLDivElement | null>;
  optionRefs: React.MutableRefObject<(HTMLDivElement | null)[]>;
  customAnswerInputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const options = question.options;
  const allowCustom = question.allowCustom !== false;
  const isCustomTextActive =
    allowCustom && !!answer && !options.some((o) => o.label === answer);

  const selectedIndex = options.findIndex((o) => answer === o.label);
  const lastOptionIndex = options.length - 1;
  const isOptionActive = (i: number) =>
    focusedRow === i || hoveredRow === i || selectedIndex === i;
  const isCustomActive =
    focusedRow === 'custom' || hoveredRow === 'custom' || isCustomTextActive;
  const isMidSepHidden = (i: number) =>
    isOptionActive(i) || isOptionActive(i - 1);
  const isBottomSepHidden = isOptionActive(lastOptionIndex) || isCustomActive;

  const useIconGrid =
    options.length >= 2 &&
    options.every(
      (o) => (!!o.icon || !!o.piece) && o.label.length <= MAX_ICON_GRID_LABEL,
    );

  return (
    <div>
      {useIconGrid ? (
        <div className="grid grid-cols-2 gap-2 @xs/chat:grid-cols-3">
          {options.map((option) => {
            const selected = answer === option.label;
            return (
              <button
                key={option.label}
                type="button"
                onClick={() => onPick(option.label)}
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
        <div role="radiogroup" aria-label={question.question} className="gap-0">
          {options.map((option, i) => {
            const selected = answer === option.label;
            const isFirst = i === 0;
            const isLast = i === options.length - 1;
            return (
              <Fragment key={option.label}>
                {i > 0 && (
                  <div className="px-3">
                    <Separator
                      className={cn(
                        'bg-gray-6/60 transition-opacity duration-(--dur-micro) ease-[ease]',
                        isMidSepHidden(i) && 'opacity-0',
                      )}
                    />
                  </div>
                )}
                <div
                  role="radio"
                  tabIndex={
                    focusedRow === i || (focusedRow === null && isFirst)
                      ? 0
                      : -1
                  }
                  aria-checked={selected}
                  ref={(el) => {
                    optionRefs.current[i] = el;
                    if (isFirst) firstOptionRef.current = el;
                    if (isLast) lastOptionRef.current = el;
                  }}
                  onClick={() => onPick(option.label)}
                  onMouseEnter={() => setHoveredRow(i)}
                  onMouseLeave={() =>
                    setHoveredRow((prev) => (prev === i ? null : prev))
                  }
                  onFocus={() => setFocusedRow(i)}
                  onBlur={() =>
                    setFocusedRow((prev) => (prev === i ? null : prev))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onPick(option.label);
                      return;
                    }
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                      e.preventDefault();
                      return;
                    }
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (isLast) {
                        customAnswerInputRef.current?.focus();
                      } else {
                        setFocusedRow(i + 1);
                        optionRefs.current[i + 1]?.focus();
                      }
                      return;
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      if (isFirst) {
                        customAnswerInputRef.current?.focus();
                      } else {
                        setFocusedRow(i - 1);
                        optionRefs.current[i - 1]?.focus();
                      }
                      return;
                    }
                  }}
                  className={cn(
                    'group flex items-center gap-3 rounded-xl px-2 py-2 text-sm font-normal cursor-pointer transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gray-8',
                    selected && 'bg-gray-4 hover:bg-gray-5',
                  )}
                >
                  {option.piece || option.icon ? (
                    <OptionIcon
                      piece={option.piece}
                      icon={option.icon}
                      selected={selected}
                      variant="list"
                    />
                  ) : (
                    <span
                      aria-hidden
                      className={cn(
                        'flex size-8 shrink-0 items-center justify-center rounded-md bg-gray-5 text-xs font-medium text-gray-11 transition-colors duration-(--dur-micro) ease-[ease]',
                        selected && 'bg-gray-12 text-gray-1',
                      )}
                    >
                      {i + 1}
                    </span>
                  )}
                  <span className="flex-1 min-w-0 leading-snug">
                    <span className="block">{option.label}</span>
                    {option.description && (
                      <span className="block text-xs text-gray-11">
                        {option.description}
                      </span>
                    )}
                  </span>
                </div>
              </Fragment>
            );
          })}
        </div>
      )}

      {allowCustom && (
        <>
          <div className="px-3">
            <Separator
              className={cn(
                'bg-gray-6/60 transition-opacity duration-(--dur-micro) ease-[ease]',
                isBottomSepHidden && 'opacity-0',
              )}
            />
          </div>

          <label
            htmlFor={fieldId}
            onMouseEnter={() => setHoveredRow('custom')}
            onMouseLeave={() =>
              setHoveredRow((prev) => (prev === 'custom' ? null : prev))
            }
            onFocus={() => setFocusedRow('custom')}
            onBlur={() =>
              setFocusedRow((prev) => (prev === 'custom' ? null : prev))
            }
            className={cn(
              'group flex items-center gap-3 rounded-xl px-2 py-2 text-sm font-normal cursor-text transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-within:bg-gray-3',
              isCustomTextActive && 'bg-gray-3 hover:bg-gray-4',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-md bg-gray-5 text-gray-11 transition-colors duration-(--dur-micro) ease-[ease] group-focus-within:bg-gray-12 group-focus-within:text-gray-1',
                isCustomTextActive && 'bg-gray-12 text-gray-1',
              )}
            >
              <Pencil className="size-3.5" />
            </span>
            <Input
              ref={customAnswerInputRef}
              id={fieldId}
              className="h-auto flex-1 min-w-0 border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0 focus-visible:border-0 dark:bg-transparent"
              placeholder={t('Type your answer...')}
              value={isCustomTextActive ? answer : ''}
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' && lastOptionRef.current) {
                  e.preventDefault();
                  lastOptionRef.current.focus();
                  return;
                }
                if (e.key === 'ArrowDown' && firstOptionRef.current) {
                  e.preventDefault();
                  firstOptionRef.current.focus();
                  return;
                }
                if (
                  e.key === 'Enter' &&
                  !e.nativeEvent.isComposing &&
                  (answer ?? '').trim()
                ) {
                  e.preventDefault();
                  onPick((answer ?? '').trim());
                }
              }}
            />
          </label>
        </>
      )}
    </div>
  );
}
