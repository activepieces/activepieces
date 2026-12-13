import {
  FlowActionType,
  StepOutput,
  StepOutputStatus,
} from '@activepieces/shared';
import { useReactFlow } from '@xyflow/react';
import { t } from 'i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback } from 'react';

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

import { useStepOutputInRun } from './use-step-output-in-run';

const LoopIterationInput = ({ stepName }: { stepName: string }) => {
  const [setLoopIndex, selectStepByName, currentIndex] = useBuilderStateContext(
    (state) => [
      state.setLoopIndex,
      state.selectStepByName,
      state.loopsIndexes[stepName] ?? 0,
    ],
  );
  const { stepOutput, steps } = useStepOutputInRun(stepName);
  const { getViewport, setViewport } = useReactFlow();
  const revealOnOpen = useCallback(
    (card: HTMLDivElement | null) => {
      if (!card) {
        return;
      }
      requestAnimationFrame(() => {
        const canvas = card.closest('.react-flow');
        if (!canvas) {
          return;
        }
        const hiddenWidth =
          canvas.getBoundingClientRect().left +
          CANVAS_EDGE_MARGIN -
          card.getBoundingClientRect().left;
        if (hiddenWidth > 0) {
          const viewport = getViewport();
          setViewport({ ...viewport, x: viewport.x + hiddenWidth });
        }
      });
    },
    [getViewport, setViewport],
  );

  const iterations =
    stepOutput?.type === FlowActionType.LOOP_ON_ITEMS
      ? stepOutput.output?.iterations ?? []
      : [];
  if (iterations.length === 0) {
    return null;
  }

  const total = Math.max(countItems(stepOutput?.input), iterations.length);
  const statuses = Array.from({ length: total }, (_, index) =>
    index < iterations.length ? getIterationStatus(iterations[index]) : NOT_RUN,
  );
  const failedIndexes = statuses.flatMap((status, index) =>
    status === StepOutputStatus.FAILED ? [index] : [],
  );
  const displayedIndex = Math.min(currentIndex, iterations.length - 1);
  const previousFailed = failedIndexes.findLast(
    (index) => index < displayedIndex,
  );
  const nextFailed = failedIndexes.find((index) => index > displayedIndex);
  const dots = total > 1 ? groupIntoDots(statuses) : [];
  const smallDots = dots.length > MAX_LARGE_DOTS;

  function showIteration(index: number) {
    setLoopIndex({ stepName, index, steps: steps ?? {} });
  }

  function showFailure(index: number) {
    const failure = flowRunUtils.findFirstFailure(iterations[index]);
    setLoopIndex({
      stepName,
      index,
      steps: steps ?? {},
      childLoopsIndexes: failure?.loopsIndexes,
    });
    if (failure) {
      selectStepByName(failure.stepName);
    }
  }

  function commitTypedNumber(input: HTMLInputElement) {
    const typed = parseInt(input.value);
    if (isNaN(typed)) {
      input.value = String(displayedIndex + 1);
      return;
    }
    const index = Math.max(0, Math.min(typed - 1, iterations.length - 1));
    input.value = String(index + 1);
    if (index !== displayedIndex) {
      showIteration(index);
    }
  }

  return (
    <div
      ref={revealOnOpen}
      className="absolute top-1 right-full mr-1.5 flex w-[182px] cursor-default flex-col gap-2.5 rounded-md border border-gray-6 bg-gray-1 p-2.5 text-xs shadow-xs"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Input
            key={displayedIndex}
            type="number"
            aria-label={t('Iteration number')}
            defaultValue={displayedIndex + 1}
            min={1}
            max={iterations.length}
            className="h-7 w-9 [appearance:textfield] rounded-md border-gray-6 bg-gray-1 px-0 text-center !text-xs font-medium shadow-none focus-visible:border-accent-9 focus-visible:ring-1 focus-visible:ring-accent-9 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitTypedNumber(e.currentTarget);
              }
            }}
            onBlur={(e) => commitTypedNumber(e.currentTarget)}
          />
          <span className="text-gray-11">{t('of {total}', { total })}</span>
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
export { LoopIterationInput };

function countItems(input: unknown): number {
  if (typeof input !== 'object' || input === null || !('items' in input)) {
    return 0;
  }
  return Array.isArray(input.items) ? input.items.length : 0;
}

function getIterationStatus(
  iteration: Record<string, StepOutput>,
): IterationStatus {
  if (flowRunUtils.findFirstFailure(iteration)) {
    return StepOutputStatus.FAILED;
  }
  return combineStatuses(
    Object.values(iteration).map((stepOutput) => stepOutput.status),
  );
}

function combineStatuses(statuses: IterationStatus[]): IterationStatus {
  const strongest = STATUS_PRIORITY.find((status) => statuses.includes(status));
  if (strongest) {
    return strongest;
  }
  return statuses.every((status) => status === NOT_RUN)
    ? NOT_RUN
    : StepOutputStatus.SUCCEEDED;
}

function groupIntoDots(statuses: IterationStatus[]): Dot[] {
  const groupSize = Math.ceil(statuses.length / MAX_DOTS);
  return Array.from(
    { length: Math.ceil(statuses.length / groupSize) },
    (_, dotIndex) => {
      const firstIndex = dotIndex * groupSize;
      const group = statuses.slice(firstIndex, firstIndex + groupSize);
      const failedOffset = group.indexOf(StepOutputStatus.FAILED);
      return {
        firstIndex,
        lastIndex: firstIndex + group.length - 1,
        targetIndex: firstIndex + Math.max(failedOffset, 0),
        status: combineStatuses(group),
      };
    },
  );
}

function getStatusLabel(status: IterationStatus): string {
  switch (status) {
    case NOT_RUN:
      return t("Didn't run");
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

function getDotLabel(dot: Dot): string {
  const name =
    dot.firstIndex === dot.lastIndex
      ? t('Iteration {index}', { index: dot.firstIndex + 1 })
      : t('Iterations {first}–{last}', {
          first: dot.firstIndex + 1,
          last: dot.lastIndex + 1,
        });
  return `${name} · ${getStatusLabel(dot.status)}`;
}

const IterationDot = ({
  dot,
  small,
  selected,
  onSelect,
}: {
  dot: Dot;
  small: boolean;
  selected: boolean;
  onSelect: () => void;
}) => {
  const className = cn(
    'block shrink-0 rounded-full transition-transform hover:scale-150',
    small ? 'size-1.25' : 'size-2.5',
    dot.status === NOT_RUN ? 'bg-gray-7' : statusColors.of(dot.status).dot,
    dot.status === StepOutputStatus.RUNNING && 'animate-pulse',
    selected && 'ring-[1.5px] ring-accent-9 ring-offset-1 ring-offset-gray-1',
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {dot.status === NOT_RUN ? (
          <span className={className} />
        ) : (
          <button
            type="button"
            tabIndex={-1}
            aria-label={getDotLabel(dot)}
            className={className}
            onClick={onSelect}
          />
        )}
      </TooltipTrigger>
      <TooltipContent side="bottom">{getDotLabel(dot)}</TooltipContent>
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

const NOT_RUN = 'NOT_RUN';
const MAX_DOTS = 600;
const MAX_LARGE_DOTS = 96;
const CANVAS_EDGE_MARGIN = 16;
const STATUS_PRIORITY: IterationStatus[] = [
  StepOutputStatus.FAILED,
  StepOutputStatus.RUNNING,
  StepOutputStatus.PAUSED,
];

type IterationStatus = StepOutputStatus | typeof NOT_RUN;

type Dot = {
  firstIndex: number;
  lastIndex: number;
  targetIndex: number;
  status: IterationStatus;
};
