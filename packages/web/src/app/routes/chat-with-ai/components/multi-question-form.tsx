import { t } from 'i18next';
import { Check, ChevronLeft } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { KeyboardEvent, useCallback, useId, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { cn } from '@/lib/utils';

import { MultiQuestion } from '../lib/message-parsers';

import { ChoiceCustomRow, ChoiceRow } from './chat-ui/choice-row';
import { StatusCard } from './chat-ui/status-card';
import {
  ChoiceCustomTile,
  ChoiceLead,
  ChoiceTile,
} from './question-inputs/question-icon';
import { RichQuestionInput } from './question-inputs/rich-question-input';

const MAX_ICON_GRID_LABEL = 24;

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

function isChoiceQuestion(
  q: MultiQuestion,
): q is Extract<MultiQuestion, { type: 'choice' }> {
  return q.type === 'choice';
}

function questionHint(q: MultiQuestion): string | null {
  switch (q.type) {
    case 'multi_choice':
      return t('Pick any');
    case 'date':
      return t('Pick a date');
    case 'date_range':
      return t('Pick a date range');
    case 'time':
      return t('In your time zone');
    case 'slider':
      return t('Pick a number');
    case 'color':
      return t('Pick one or type a hex code');
    default:
      return null;
  }
}

export function MultiQuestionForm({
  questions,
  onSubmit,
}: {
  questions: MultiQuestion[];
  onSubmit: (text: string) => void;
}) {
  const [currentStep, setCurrentStep] = useState(0);
  const [shownStep, setShownStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [answerValues, setAnswerValues] = useState<Record<number, unknown>>({});
  const [customOpen, setCustomOpen] = useState<Record<number, boolean>>({});
  const [customDrafts, setCustomDrafts] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const changingStep = useRef(false);
  const reduceMotion = useReducedMotion();
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [inputDrafts, setInputDrafts] = useState<Record<number, string>>({});
  const fieldId = useId();
  const titleId = useId();
  const metaId = useId();

  const isLastStep = currentStep === questions.length - 1;
  const currentAnswer = answers[currentStep]?.trim() ?? '';

  function setAnswer(value: string) {
    setAnswers((prev) => ({ ...prev, [currentStep]: value }));
  }

  function selectOption(label: string) {
    setAnswer(label);
    setCustomOpen((prev) => ({ ...prev, [currentStep]: false }));
  }

  function openCustom() {
    if (customOpen[currentStep]) return;
    setAnswer(customDrafts[currentStep] ?? '');
    setCustomOpen((prev) => ({ ...prev, [currentStep]: true }));
  }

  function changeCustom(value: string) {
    setCustomDrafts((prev) => ({ ...prev, [currentStep]: value }));
    setAnswer(value);
  }

  function goNext(from: number) {
    if (changingStep.current) return;
    changingStep.current = true;
    setDirection(1);
    setCurrentStep((s) =>
      s === from ? Math.min(s + 1, questions.length - 1) : s,
    );
  }

  function goBack(from: number) {
    if (changingStep.current) return;
    changingStep.current = true;
    setDirection(-1);
    setCurrentStep((s) => (s === from ? Math.max(s - 1, 0) : s));
  }

  const setRichAnswer = useCallback(
    (next: { display: string; value: unknown }) => {
      setAnswers((prev) => ({ ...prev, [currentStep]: next.display }));
      setAnswerValues((prev) => ({ ...prev, [currentStep]: next.value }));
    },
    [currentStep],
  );

  const setInputDraft = useCallback(
    (next: string | undefined) => {
      setInputDrafts((prev) => {
        const updated = { ...prev };
        if (next === undefined) {
          delete updated[currentStep];
        } else {
          updated[currentStep] = next;
        }
        return updated;
      });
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

  function handleNext() {
    if (!currentAnswer || changingStep.current) return;
    if (!isLastStep) {
      goNext(currentStep);
      return;
    }
    if (submitted) return;
    setSubmitted(true);
    onSubmit(buildRecap(answers).join('\n'));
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
  const stepDirection = reduceMotion ? 0 : direction;

  const meta = [
    questions.length > 1
      ? t('Question {current} of {total}', {
          current: currentStep + 1,
          total: questions.length,
        })
      : null,
    questionHint(q),
  ]
    .filter((part) => part !== null)
    .join(' · ');
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const footerStep = Math.min(shownStep, questions.length - 1);
  const footerQuestion = questions[footerStep] ?? q;
  const footerValue = answerValues[footerStep];
  const footerSelectedCount = Array.isArray(footerValue)
    ? footerValue.length
    : 0;
  const primaryLabel =
    footerStep < questions.length - 1
      ? t('Next')
      : footerQuestion.type === 'multi_choice' && footerSelectedCount > 0
      ? t('Send {n}', { n: footerSelectedCount })
      : t('Send');
  const footerAnswer = answers[footerStep]?.trim() ?? '';
  const hasSlot =
    footerQuestion.type === 'time' ||
    footerQuestion.type === 'slider' ||
    footerQuestion.type === 'color';
  const levelFooter = footerQuestion.type === 'date';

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
        <div className="grid gap-y-3">
          <AnimatePresence
            mode="wait"
            custom={stepDirection}
            onExitComplete={() => {
              changingStep.current = false;
              setShownStep(currentStep);
            }}
          >
            <motion.div
              key={`step-${currentStep}`}
              className="col-start-1 row-start-1 flex flex-col gap-3"
              custom={stepDirection}
              variants={stepVariants}
              initial="enter"
              animate="center"
              exit="exit"
            >
              <div className="flex flex-col">
                <div id={titleId} className="text-sm font-medium text-gray-12">
                  {q.question}
                </div>
                {meta &&
                  (q.type === 'time' ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div
                          id={metaId}
                          tabIndex={0}
                          className="w-fit rounded-sm text-[13px] leading-5 text-gray-11 outline-none focus-visible:ring-1 focus-visible:ring-gray-8"
                        >
                          {meta}
                        </div>
                      </TooltipTrigger>
                      <TooltipContent>{zone}</TooltipContent>
                    </Tooltip>
                  ) : (
                    <div
                      id={metaId}
                      className="text-[13px] leading-5 text-gray-11"
                    >
                      {meta}
                    </div>
                  ))}
              </div>
              {isChoiceQuestion(q) ? (
                <ChoiceBody
                  question={q}
                  labelId={titleId}
                  describedBy={meta ? metaId : undefined}
                  answer={answers[currentStep]}
                  customOpen={customOpen[currentStep] === true}
                  onSelect={selectOption}
                  onOpenCustom={openCustom}
                  onCustomChange={changeCustom}
                  onSubmit={handleNext}
                />
              ) : (
                <RichQuestionInput
                  question={q}
                  fieldId={fieldId}
                  labelId={titleId}
                  describedBy={meta ? metaId : undefined}
                  displayValue={answers[currentStep] ?? ''}
                  value={answerValues[currentStep]}
                  draft={inputDrafts[currentStep]}
                  slot={slot}
                  onDraftChange={setInputDraft}
                  onChange={setRichAnswer}
                  onSubmit={handleNext}
                />
              )}
            </motion.div>
          </AnimatePresence>
          <div
            className={cn(
              'col-start-1 flex flex-wrap items-center gap-x-4 gap-y-3 pt-1',
              levelFooter
                ? 'row-start-1 self-end justify-self-end'
                : 'row-start-2',
            )}
          >
            <div ref={setSlot} className="contents" />
            <div
              className={cn(
                'ms-auto flex items-center justify-end gap-2',
                !hasSlot && !levelFooter && 'w-full',
              )}
            >
              {footerStep > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={cn(
                    'gap-1 text-gray-11 hover:bg-transparent hover:text-gray-12 has-[>svg]:ps-0 has-[>svg]:pe-2.5',
                    !hasSlot && 'me-auto',
                  )}
                  onClick={() => goBack(currentStep)}
                >
                  <ChevronLeft />
                  {t('Back')}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                className="px-3.5 font-medium"
                disabled={!footerAnswer}
                onClick={(e) => {
                  if (e.detail > 1) return;
                  handleNext();
                }}
              >
                {primaryLabel}
              </Button>
            </div>
          </div>
        </div>
      </StatusCard>
    </motion.div>
  );
}

function ChoiceBody({
  question,
  labelId,
  describedBy,
  answer,
  customOpen,
  onSelect,
  onOpenCustom,
  onCustomChange,
  onSubmit,
}: {
  question: Extract<MultiQuestion, { type: 'choice' }>;
  labelId: string;
  describedBy?: string;
  answer: string | undefined;
  customOpen: boolean;
  onSelect: (label: string) => void;
  onOpenCustom: () => void;
  onCustomChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const initialFocusDone = useRef(false);
  const focusedField = useRef<HTMLElement | null>(null);

  const options = question.options;
  const allowCustom = question.allowCustom !== false;
  const customIndex = options.length;
  const itemCount = options.length + (allowCustom ? 1 : 0);
  const selectedIndex = customOpen
    ? customIndex
    : options.findIndex((o) => o.label === answer);
  const tabStop = Math.max(selectedIndex, 0);
  const useIconGrid =
    options.length >= 2 &&
    options.every(
      (o) => (!!o.icon || !!o.piece) && o.label.length <= MAX_ICON_GRID_LABEL,
    );

  function register(index: number) {
    return (el: HTMLElement | null) => {
      itemRefs.current[index] = el;
      if (el && index === tabStop && !initialFocusDone.current) {
        initialFocusDone.current = true;
        if (!chatDom.composerFocused()) {
          el.dataset.quiet = '';
          el.focus({ preventScroll: true });
        }
      }
    };
  }

  function registerCustom(el: HTMLElement | null) {
    itemRefs.current[customIndex] = el;
    if (el && customOpen && el !== focusedField.current) {
      focusedField.current = el;
      el.focus({ preventScroll: true });
    }
  }

  function activate(index: number) {
    if (index === customIndex && allowCustom) {
      onOpenCustom();
      return;
    }
    onSelect(options[index].label);
  }

  function moveFrom({ index, delta }: { index: number; delta: number }) {
    const next = (index + delta + itemCount) % itemCount;
    if (next < options.length) onSelect(options[next].label);
    itemRefs.current[next]?.focus();
  }

  function handleItemKeyDown(index: number, e: KeyboardEvent<HTMLElement>) {
    delete e.currentTarget.dataset.quiet;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      moveFrom({ index, delta: 1 });
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      moveFrom({ index, delta: -1 });
    } else if (e.key === ' ') {
      e.preventDefault();
      activate(index);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (index === customIndex && allowCustom) {
        onOpenCustom();
        return;
      }
      if (index === selectedIndex) {
        onSubmit();
        return;
      }
      onSelect(options[index].label);
    }
  }

  function handleFieldKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveFrom({ index: customIndex, delta: 1 });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveFrom({ index: customIndex, delta: -1 });
    } else if (e.key === 'Escape') {
      chatDom.claimEscape(e.nativeEvent);
      itemRefs.current[0]?.focus();
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      onSubmit();
    }
  }

  const customProps = {
    open: customOpen,
    value: answer ?? '',
    onOpen: onOpenCustom,
    onChange: onCustomChange,
    onFieldKeyDown: handleFieldKeyDown,
    itemRef: registerCustom,
    tabIndex: tabStop === customIndex ? 0 : -1,
  };

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelId}
      aria-describedby={describedBy}
      className={useIconGrid ? 'flex flex-wrap gap-2' : 'flex flex-col gap-1'}
    >
      {options.map((option, i) => {
        const selected = !customOpen && answer === option.label;
        return useIconGrid ? (
          <ChoiceTile
            key={option.label}
            ref={register(i)}
            selected={selected}
            label={option.label}
            piece={option.piece}
            icon={option.icon}
            tabIndex={i === tabStop ? 0 : -1}
            onSelect={() => onSelect(option.label)}
            onKeyDown={(e) => handleItemKeyDown(i, e)}
          />
        ) : (
          <ChoiceRow
            key={option.label}
            ref={register(i)}
            kind="radio"
            selected={selected}
            label={option.label}
            description={option.description}
            leading={
              option.piece || option.icon ? (
                <ChoiceLead piece={option.piece} icon={option.icon} />
              ) : undefined
            }
            tabIndex={i === tabStop ? 0 : -1}
            onSelect={() => onSelect(option.label)}
            onKeyDown={(e) => handleItemKeyDown(i, e)}
          />
        );
      })}
      {allowCustom &&
        (useIconGrid ? (
          <ChoiceCustomTile
            {...customProps}
            onKeyDown={(e) => handleItemKeyDown(customIndex, e)}
          />
        ) : (
          <ChoiceCustomRow
            {...customProps}
            onKeyDown={(e) => handleItemKeyDown(customIndex, e)}
          />
        ))}
    </div>
  );
}
