import { FlowActionType, StepOutputStatus } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { flowRunUtils } from '@/features/flow-runs';
import { statusColors } from '@/lib/status-colors';
import { cn } from '@/lib/utils';

import { useBuilderStateContext } from '../builder-hooks';
import { flowCanvasHooks } from '../flow-canvas/hooks';

import {
  IterationDot as Dot,
  IterationStatus,
  loopIterationUtils,
} from './loop-iteration-utils';
import { useStepOutputInRun } from './use-step-output-in-run';

const LoopIterationInput = ({ stepName }: { stepName: string }) => {
  const [setLoopIndex, currentIndex, isHorizontal] = useBuilderStateContext(
    (state) => [
      state.setLoopIndex,
      state.loopsIndexes[stepName] ?? 0,
      state.canvasOrientation === 'horizontal',
    ],
  );
  const showFailureOnCanvas = flowCanvasHooks.useShowFailure();
  const { stepOutput, steps } = useStepOutputInRun(stepName);
  const dotLimits = isHorizontal ? HORIZONTAL_DOT_LIMITS : VERTICAL_DOT_LIMITS;
  const [typedNumber, setTypedNumber] = useState<string | null>(null);

  const loop = useMemo(() => {
    const iterations =
      stepOutput?.type === FlowActionType.LOOP_ON_ITEMS
        ? stepOutput.output?.iterations ?? []
        : [];
    const statuses = loopIterationUtils.getStatuses({
      iterations,
      total: loopIterationUtils.countItems(stepOutput?.input),
    });
    return {
      iterations,
      statuses,
      failedIndexes: statuses.flatMap((status, index) =>
        status === StepOutputStatus.FAILED ? [index] : [],
      ),
      dots:
        statuses.length > 1
          ? loopIterationUtils.groupIntoDots({
              statuses,
              maxDots: dotLimits.max,
            })
          : [],
      isRunning: stepOutput?.status === StepOutputStatus.RUNNING,
    };
  }, [stepOutput, dotLimits]);

  const { iterations, statuses, failedIndexes, dots, isRunning } = loop;
  if (iterations.length === 0) {
    return null;
  }

  const displayedIndex = Math.min(currentIndex, iterations.length - 1);
  const previousFailed = failedIndexes.findLast(
    (index) => index < displayedIndex,
  );
  const nextFailed = failedIndexes.find((index) => index > displayedIndex);
  const smallDots = dots.length > dotLimits.large;

  function showIteration(index: number) {
    setLoopIndex({ stepName, index, steps: steps ?? {} });
  }

  function showFailure(index: number) {
    const failure = flowRunUtils.findIterationFailure({
      loopName: stepName,
      index,
      iteration: iterations[index],
    });
    if (!failure) {
      showIteration(index);
      return;
    }
    showFailureOnCanvas({ failure, steps: steps ?? {} });
  }

  function commitTypedNumber() {
    if (typedNumber === null) {
      return;
    }
    setTypedNumber(null);
    const typed = parseInt(typedNumber);
    if (isNaN(typed)) {
      return;
    }
    const index = Math.max(0, Math.min(typed - 1, iterations.length - 1));
    if (index !== displayedIndex) {
      showIteration(index);
    }
  }

  return (
    <div
      data-loop-control
      className={cn(
        'absolute flex cursor-default flex-col gap-2.5 rounded-md border border-gray-6 bg-gray-1 p-2.5 text-xs shadow-xs',
        isHorizontal ? 'top-full -translate-x-1/2' : 'top-1 right-full',
      )}
      style={{
        width: loopIterationUtils.CARD.width,
        ...(isHorizontal
          ? {
              marginTop: loopIterationUtils.CARD.belowLabel,
              left: `calc(50% - ${loopIterationUtils.CARD.shiftLeft}px)`,
            }
          : { marginRight: loopIterationUtils.CARD.gap }),
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Input
            type="number"
            aria-label={t('Iteration number')}
            value={typedNumber ?? String(displayedIndex + 1)}
            min={1}
            max={iterations.length}
            className="h-7 w-9 [appearance:textfield] rounded-md border-gray-6 bg-gray-1 px-0 text-center !text-xs font-medium shadow-none focus-visible:border-accent-9 focus-visible:ring-1 focus-visible:ring-accent-9 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            onChange={(e) => setTypedNumber(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitTypedNumber();
              }
              if (e.key === 'Escape') {
                setTypedNumber(null);
              }
              const step = ARROW_STEPS[e.key];
              if (step) {
                e.preventDefault();
                setTypedNumber(null);
                showIteration(
                  Math.max(
                    0,
                    Math.min(displayedIndex + step, iterations.length - 1),
                  ),
                );
              }
            }}
            onBlur={commitTypedNumber}
          />
          <span className="text-gray-11">
            {t('of {total}', { total: statuses.length })}
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          <IterationButton
            direction="previous"
            label={t('Previous iteration')}
            disabled={displayedIndex === 0}
            onClick={() => showIteration(displayedIndex - 1)}
          />
          <IterationButton
            direction="next"
            label={t('Next iteration')}
            disabled={displayedIndex === iterations.length - 1}
            onClick={() => showIteration(displayedIndex + 1)}
          />
        </div>
      </div>
      {failedIndexes.length > 0 && (
        <div className="flex h-7 shrink-0 items-center justify-between rounded-md bg-danger-3 pr-1 pl-2">
          <div className="flex items-center gap-1.5">
            <span className="size-2 shrink-0 rounded-full bg-danger-10" />
            <span className="font-medium text-danger-11">
              {t('{count} failed', { count: failedIndexes.length })}
            </span>
          </div>
          <div className="flex items-center gap-0.5">
            <IterationButton
              direction="previous"
              danger
              label={
                previousFailed === undefined
                  ? t('Previous failed')
                  : t('Previous failed · #{index}', {
                      index: previousFailed + 1,
                    })
              }
              disabled={previousFailed === undefined}
              onClick={() => showFailure(previousFailed ?? 0)}
            />
            <IterationButton
              direction="next"
              danger
              label={
                nextFailed === undefined
                  ? t('Next failed')
                  : t('Next failed · #{index}', { index: nextFailed + 1 })
              }
              disabled={nextFailed === undefined}
              onClick={() => showFailure(nextFailed ?? 0)}
            />
          </div>
        </div>
      )}
      {dots.length > 0 && (
        <div
          className={cn(
            'grid justify-between',
            smallDots
              ? 'grid-cols-[repeat(23,5px)] gap-y-0.5'
              : 'grid-cols-[repeat(12,10px)] gap-y-1',
          )}
        >
          {dots.map((dot) => (
            <IterationDot
              key={dot.firstIndex}
              dot={dot}
              small={smallDots}
              pending={isRunning}
              selected={
                displayedIndex >= dot.firstIndex &&
                displayedIndex <= dot.lastIndex
              }
              onSelect={() =>
                showIteration(Math.min(dot.targetIndex, iterations.length - 1))
              }
            />
          ))}
        </div>
      )}
    </div>
  );
};

LoopIterationInput.displayName = 'LoopIterationInput';
export { LoopIterationInput, getStatusLabel };

function getStatusLabel({
  status,
  pending,
}: {
  status: IterationStatus;
  pending: boolean;
}): string {
  switch (status) {
    case loopIterationUtils.NOT_RUN:
      return pending ? t('Pending') : t("Didn't run");
    case loopIterationUtils.PARTLY_RUN:
      return t('Partly ran');
    case StepOutputStatus.FAILED:
      return t('Failed');
    case StepOutputStatus.RUNNING:
      return t('Running');
    case StepOutputStatus.PAUSED:
      return t('Paused');
    case StepOutputStatus.STOPPED:
      return t('Stopped');
    default:
      return t('Succeeded');
  }
}

function getDotLabel({ dot, pending }: { dot: Dot; pending: boolean }) {
  const name =
    dot.firstIndex === dot.lastIndex
      ? t('Iteration {index}', { index: dot.firstIndex + 1 })
      : t('Iterations {first}–{last}', {
          first: dot.firstIndex + 1,
          last: dot.lastIndex + 1,
        });
  return `${name} · ${getStatusLabel({ status: dot.status, pending })}`;
}

function getDotColor(status: IterationStatus): string {
  switch (status) {
    case loopIterationUtils.NOT_RUN:
      return 'bg-gray-7';
    case loopIterationUtils.PARTLY_RUN:
      return statusColors.of(StepOutputStatus.SUCCEEDED).dot;
    default:
      return statusColors.of(status).dot;
  }
}

const IterationDot = ({
  dot,
  small,
  pending,
  selected,
  onSelect,
}: {
  dot: Dot;
  small: boolean;
  pending: boolean;
  selected: boolean;
  onSelect: () => void;
}) => {
  const label = getDotLabel({ dot, pending });
  const className = cn(
    'block shrink-0 rounded-full transition-transform hover:scale-150',
    small ? 'size-1.25' : 'size-2.5',
    getDotColor(dot.status),
    dot.status === StepOutputStatus.RUNNING && 'animate-pulse',
    selected && 'ring-[1.5px] ring-accent-9 ring-offset-1 ring-offset-gray-1',
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {dot.status === loopIterationUtils.NOT_RUN ? (
          <span className={className} />
        ) : (
          <button
            type="button"
            tabIndex={-1}
            aria-label={label}
            className={className}
            onClick={onSelect}
          />
        )}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
};

const IterationButton = ({
  direction,
  label,
  disabled,
  danger = false,
  onClick,
}: {
  direction: 'previous' | 'next';
  label: string;
  disabled: boolean;
  danger?: boolean;
  onClick: () => void;
}) => {
  const Icon = direction === 'previous' ? ChevronLeft : ChevronRight;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
          className={cn(
            'rounded-sm focus-visible:border-transparent focus-visible:ring-[1.5px] focus-visible:ring-accent-9',
            danger
              ? 'size-5.5 text-danger-11 hover:bg-danger-4 hover:text-danger-11 disabled:opacity-40'
              : 'size-6 text-gray-11',
          )}
        >
          <Icon className="size-3.5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
};

const VERTICAL_DOT_LIMITS = { large: 96, max: 184 };
const ARROW_STEPS: Record<string, number> = { ArrowUp: 1, ArrowDown: -1 };
const HORIZONTAL_DOT_LIMITS = { large: 48, max: 161 };
