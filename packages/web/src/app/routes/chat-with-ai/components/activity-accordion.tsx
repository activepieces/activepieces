import { isObject } from '@activepieces/core-utils';
import { t } from 'i18next';
import { ChevronDown, Code } from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useMemo, useState } from 'react';

import { SimpleJsonViewer } from '@/components/custom/simple-json-viewer';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { TextShimmer } from '@/components/ui/text-shimmer';
import {
  AnyToolPart,
  ThinkingStep,
  chatPartUtils,
} from '@/features/chat/lib/chat-types';
import { chatUtils } from '@/features/chat/lib/chat-utils';
import { toolIconUtils } from '@/features/chat/lib/tool-icons';
import { PieceIcon } from '@/features/pieces/components/piece-icon';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { cn } from '@/lib/utils';

export function ThinkingBlock({
  thinkingSteps,
  isStreaming,
  thinkingDurationMs,
  onOpenChange,
}: {
  thinkingSteps: ThinkingStep[];
  isStreaming: boolean;
  thinkingDurationMs?: number;
  onOpenChange?: (open: boolean) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  const handleOpenChange = useCallback(
    (open: boolean) => {
      setIsOpen(open);
      onOpenChange?.(open);
    },
    [onOpenChange],
  );

  const hasSteps = thinkingSteps.length > 0;

  if (!hasSteps && !isStreaming) return null;

  const isExpandable = hasSteps;

  const toolCount = thinkingSteps.filter((step) => step.kind === 'tool').length;
  const doneLabel =
    toolCount > 0
      ? t('{count, plural, =1 {Checked 1 thing} other {Checked # things}}', {
          count: toolCount,
        })
      : formatThinkingDuration(thinkingDurationMs);
  const doneDuration =
    toolCount > 0 ? formatShortDuration(thinkingDurationMs) : null;

  return (
    <motion.div
      initial={isStreaming ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
    >
      <Collapsible open={isOpen} onOpenChange={handleOpenChange}>
        <button
          type="button"
          disabled={!isExpandable}
          onClick={() => handleOpenChange(!isOpen)}
          className={cn(
            'flex items-center gap-1.5 text-sm text-gray-11 text-left w-full',
            isExpandable &&
              'hover:text-gray-12 transition-colors duration-(--dur-micro) ease-[ease] cursor-pointer',
          )}
        >
          {isStreaming ? (
            <TextShimmer className="text-sm" duration={2}>
              {t('Thinking...')}
            </TextShimmer>
          ) : (
            <>
              <span>{doneLabel}</span>
              {doneDuration && (
                <span className="text-gray-9 tabular-nums">{doneDuration}</span>
              )}
            </>
          )}
          <ChevronDown
            className={cn(
              'size-3.5 shrink-0 transition-[rotate,opacity] duration-(--dur-base) ease-(--ease-ap-out) motion-reduce:transition-none',
              isOpen && 'rotate-180',
              isExpandable ? 'opacity-50 text-gray-11' : 'opacity-0',
            )}
          />
        </button>

        <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
          <div className="mt-2 space-y-0.5">
            {thinkingSteps.map((step, idx) => (
              <StepRenderer
                key={
                  step.kind === 'tool'
                    ? step.part.toolCallId
                    : `${step.kind}-${idx}`
                }
                step={step}
              />
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </motion.div>
  );
}

function StepRenderer({ step }: { step: ThinkingStep }) {
  switch (step.kind) {
    case 'reasoning':
      return (
        <p className="max-h-64 overflow-y-auto py-0.5 text-sm text-gray-11 whitespace-pre-wrap break-words">
          {step.text}
        </p>
      );
    case 'thinking-status':
      return (
        <div className="py-0.5">
          <p className="text-sm text-gray-11">{step.text}</p>
        </div>
      );
    case 'tool':
      return <ToolStepRow part={step.part} description={step.description} />;
  }
}

function ToolStepRow({
  part,
  description,
}: {
  part: AnyToolPart;
  description: string | null;
}) {
  const status = chatPartUtils.deriveToolStatus(part);
  const { activeTitle, doneTitle } = chatPartUtils.extractToolTitles(part);
  const activeFallback = chatUtils.formatToolActionName({ part });
  const doneFallback = chatUtils.formatToolDoneTitle({ part });
  const rawInput = isObject(part.input) ? part.input : undefined;
  const isRunCode = chatPartUtils.getToolPartName(part) === 'ap_run_code';
  const recipeLines = useMemo(() => {
    if (!isRunCode || !Array.isArray(rawInput?.recipe)) return [];
    return rawInput.recipe.filter(
      (line): line is string => typeof line === 'string',
    );
  }, [isRunCode, rawInput]);
  const codeSource = useMemo(() => {
    if (!isRunCode || !rawInput) return null;
    const code = typeof rawInput.code === 'string' ? rawInput.code : '';
    const packageJson =
      typeof rawInput.packageJson === 'string' ? rawInput.packageJson : '';
    if (!code && !packageJson) return null;
    return packageJson ? `${code}\n\n// package.json\n${packageJson}` : code;
  }, [isRunCode, rawInput]);
  const resolvedDescription =
    description ??
    (rawInput &&
    typeof rawInput.description === 'string' &&
    rawInput.description
      ? rawInput.description
      : null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const input = useMemo(() => {
    if (!rawInput) return undefined;
    const {
      title: _t,
      description: _d,
      activeTitle: _a,
      doneTitle: _dt,
      ...rest
    } = rawInput;
    if (isRunCode) {
      delete rest.code;
      delete rest.packageJson;
      delete rest.inputFileIds;
      delete rest.input;
      delete rest.recipe;
    }
    return Object.keys(rest).length > 0 ? rest : undefined;
  }, [rawInput, isRunCode]);
  const output = chatPartUtils.extractToolOutputText(part);
  const hasInput = input && Object.keys(input).length > 0;
  const hasOutput = Boolean(output);
  const hasDetails = hasInput || hasOutput;
  const parsedOutput = useMemo(
    () => (detailsOpen && output ? tryParseJson(output) : undefined),
    [detailsOpen, output],
  );
  const pieceNames = useMemo(
    () => chatPartUtils.extractPieceNames(rawInput),
    [rawInput],
  );
  const { summaries: pieceSummaries } = piecesHooks.usePieceSummariesByNames({
    names: pieceNames,
  });
  const matchedPieces = pieceSummaries.filter((p) => p.logoUrl);

  const ToolIcon = toolIconUtils.getToolIcon(
    chatPartUtils.getToolPartName(part),
  );

  const label =
    status === 'running'
      ? activeTitle ?? activeFallback
      : status === 'completed'
      ? doneTitle ?? doneFallback
      : doneFallback;

  return (
    <div className="py-1">
      {recipeLines.length > 0 ? (
        <div className="mb-1.5 overflow-hidden rounded-xl border border-gray-6 bg-gray-3/20">
          <div className="flex items-center gap-2 border-b border-gray-6/60 px-3 py-1">
            <Code className="size-3 shrink-0 text-accent-11/80" />
            <span className="text-xs font-medium text-gray-11">
              {t('What this code does')}
            </span>
          </div>
          <div className="space-y-0.5 px-3 py-2 font-mono text-xs leading-relaxed">
            {recipeLines.map((line, idx) => (
              <div
                key={`${idx}-${line}`}
                className="flex items-start gap-2 text-gray-12/75"
              >
                <span className="select-none pt-px text-accent-11/70">›</span>
                <span>{line}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        resolvedDescription && (
          <p className="text-sm text-gray-11 mb-1.5">{resolvedDescription}</p>
        )
      )}
      <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
        {status === 'running' ? (
          <TextShimmer
            as="div"
            className={cn(
              'inline-flex items-center gap-2 rounded-xl border px-4 py-1.5 text-sm border-gray-6',
              hasDetails && 'cursor-pointer',
            )}
            duration={2}
            onClick={() => hasDetails && setDetailsOpen(!detailsOpen)}
          >
            <ToolIcon className="size-4 shrink-0 text-gray-11 animate-pulse motion-reduce:animate-none" />
            {label}
            {matchedPieces.map((piece) => (
              <PieceIcon
                key={piece.name}
                displayName={piece.displayName}
                logoUrl={piece.logoUrl!}
                size="xxs"
                border={false}
                showTooltip={false}
              />
            ))}
          </TextShimmer>
        ) : (
          <div>
            <div
              className={cn(
                'inline-flex items-center gap-2 rounded-xl border px-4 py-1.5 text-sm border-gray-6',
                hasDetails && 'cursor-pointer',
              )}
              onClick={() => hasDetails && setDetailsOpen(!detailsOpen)}
            >
              <ToolIcon className="size-4 shrink-0 text-gray-11" />
              <span className="text-sm text-gray-11">{label}</span>
              {matchedPieces.map((piece) => (
                <PieceIcon
                  key={piece.name}
                  displayName={piece.displayName}
                  logoUrl={piece.logoUrl!}
                  size="xxs"
                  border={false}
                  showTooltip={false}
                />
              ))}
            </div>
          </div>
        )}
        {hasDetails && (
          <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
            <div className="mt-1 rounded-xl bg-gray-3/30 px-3 py-2 space-y-2 text-xs">
              {hasInput && input && (
                <div>
                  <p className="text-gray-11 font-medium mb-0.5">
                    {t('Input')}
                  </p>
                  <SimpleJsonViewer
                    data={input}
                    hideCopyButton={true}
                    maxHeight={100}
                    fontSize="11px"
                  />
                </div>
              )}
              {hasOutput && parsedOutput !== undefined && (
                <div>
                  <p className="text-gray-11 font-medium mb-0.5">
                    {t('Output')}
                  </p>
                  <SimpleJsonViewer
                    data={parsedOutput}
                    hideCopyButton={true}
                    maxHeight={120}
                    fontSize="11px"
                  />
                </div>
              )}
            </div>
          </CollapsibleContent>
        )}
      </Collapsible>
      {codeSource && (
        <Collapsible
          open={codeOpen}
          onOpenChange={setCodeOpen}
          className="mt-1.5"
        >
          <button
            type="button"
            onClick={() => setCodeOpen(!codeOpen)}
            className="flex items-center gap-1 text-xs text-gray-11 hover:text-gray-12 transition-colors duration-(--dur-micro) ease-[ease]"
          >
            <Code className="size-3 shrink-0" />
            {codeOpen ? t('Hide code') : t('View code')}
          </button>
          <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
            <pre className="mt-1 max-h-64 overflow-auto rounded-xl bg-gray-3/40 px-3 py-2 text-xs font-mono whitespace-pre-wrap break-words text-gray-11">
              {codeSource}
            </pre>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}

function formatShortDuration(ms: number | undefined): string | null {
  if (ms === undefined) return null;
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds <= 0) return null;
  if (totalSeconds < 60) return t('{seconds}s', { seconds: totalSeconds });
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes < 60) return t('{minutes}m', { minutes });
  return t('{hours}h {minutes}m', {
    hours: Math.floor(minutes / 60),
    minutes: minutes % 60,
  });
}

function formatThinkingDuration(ms: number | undefined): string {
  if (ms === undefined) return t('Thought for a few seconds');
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds <= 0) return t('Thought for a moment');
  if (totalSeconds < 60) {
    return t(
      'Thought for {seconds} {seconds, plural, =1 {second} other {seconds}}',
      {
        seconds: totalSeconds,
      },
    );
  }
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes < 60) {
    return t(
      'Thought for {minutes} {minutes, plural, =1 {minute} other {minutes}}',
      {
        minutes,
      },
    );
  }
  const hours = Math.floor(minutes / 60);
  const remainMinutes = minutes % 60;
  if (remainMinutes > 0) {
    return t(
      'Thought for {hours} {hours, plural, =1 {hour} other {hours}} {minutes} {minutes, plural, =1 {minute} other {minutes}}',
      { hours, minutes: remainMinutes },
    );
  }
  return t('Thought for {hours} {hours, plural, =1 {hour} other {hours}}', {
    hours,
  });
}

function tryParseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}
