import {
  flowStructureUtil,
  Step,
  StepOutputStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleX,
  ListTree,
  LoaderCircle,
  PanelLeftClose,
  PauseCircle,
} from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { stepsHooks } from '@/features/pieces';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { useBuilderStateContext } from '../builder-hooks';
import { flowCanvasHooks } from '../flow-canvas/hooks';

import { IterationStatus } from './loop-iteration-utils';
import { LoopPosition, RunStepRow, runStepsUtils } from './run-steps-utils';

const RunStepsPanel = () => {
  const [run, trigger, loopsIndexes, selectedStep, setLoopIndex, selectStep] =
    useBuilderStateContext((state) => [
      state.run,
      state.flowVersion.trigger,
      state.loopsIndexes,
      state.selectedStep,
      state.setLoopIndex,
      state.selectStepByName,
    ]);
  const [open, setOpen] = useState(readOpen);
  const [failedOnly, setFailedOnly] = useState(readFailedOnly);
  const [openOthers, setOpenOthers] = useState<string[]>([]);
  const [collapsedIteration, setCollapsedIteration] = useState<string | null>(
    null,
  );
  const revealStep = flowCanvasHooks.useRevealStep();
  const allSteps = useMemo(
    () => flowStructureUtil.getAllSteps(trigger),
    [trigger],
  );
  const scrollSelectedIntoView = useCallback((row: HTMLElement | null) => {
    row?.scrollIntoView({ block: 'nearest' });
  }, []);

  if (!run) {
    return null;
  }

  function changeOpen(value: boolean) {
    localStorage.setItem(OPEN_KEY, value ? 'open' : 'closed');
    setOpen(value);
  }

  function changeFailedOnly(value: boolean) {
    localStorage.setItem(FAILED_ONLY_KEY, String(value));
    setFailedOnly(value);
  }

  if (!open) {
    return (
      <Button
        variant="outline"
        size="xs"
        className="shadow-xs"
        onClick={() => changeOpen(true)}
      >
        <ListTree />
        {t('Steps')}
      </Button>
    );
  }

  const steps = run.steps ?? {};
  const rows = runStepsUtils.buildRows({
    allSteps,
    steps,
    loopsIndexes,
    failedOnly,
    openOthers,
    collapsedIteration,
  });

  function showPosition(path: LoopPosition[]) {
    const [outer, ...inner] = path;
    if (!outer) {
      return;
    }
    setLoopIndex({
      stepName: outer.loopName,
      index: outer.index,
      steps,
      childLoopsIndexes: Object.fromEntries(
        inner.map((position) => [position.loopName, position.index]),
      ),
    });
  }

  function onRowClick(row: RunStepRow) {
    switch (row.kind) {
      case 'step': {
        showPosition(row.path);
        selectStep(row.step.name);
        revealStep({ stepName: row.step.name, animate: true });
        return;
      }
      case 'iteration': {
        if (row.index === (loopsIndexes[row.loopName] ?? 0)) {
          setCollapsedIteration(row.expanded ? row.key : null);
          return;
        }
        setCollapsedIteration(null);
        showPosition([
          ...row.path,
          { loopName: row.loopName, index: row.index },
        ]);
        return;
      }
      case 'others': {
        setOpenOthers((keys) =>
          keys.includes(row.key)
            ? keys.filter((key) => key !== row.key)
            : [...keys, row.key],
        );
        return;
      }
    }
  }

  return (
    <RunStepsPanelFrame
      failedOnly={failedOnly}
      onFailedOnlyChange={changeFailedOnly}
      onClose={() => changeOpen(false)}
    >
      {rows.length === 0 && failedOnly && (
        <div className="flex flex-col items-center gap-1 px-4 py-5 text-center">
          <span className="text-sm font-medium text-gray-12">
            {t('No failed steps')}
          </span>
          <span className="text-xs text-gray-11">
            {t('Every step in this run succeeded.')}
          </span>
          <Button
            variant="link"
            size="xs"
            className="mt-2"
            onClick={() => changeFailedOnly(false)}
          >
            {t('Show all steps')}
          </Button>
        </div>
      )}
      {rows.length === 0 && !failedOnly && <SkeletonRows />}
      {rows.length > 0 && (
        <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto p-1.5">
          {rows.map((row) => {
            const selected =
              row.kind === 'step' && row.step.name === selectedStep;
            return (
              <RunStepRowButton
                key={row.key}
                row={row}
                selected={selected}
                ref={selected ? scrollSelectedIntoView : undefined}
                stepNumber={
                  row.kind === 'step'
                    ? allSteps.indexOf(row.step) + 1
                    : undefined
                }
                onClick={() => onRowClick(row)}
              />
            );
          })}
        </div>
      )}
    </RunStepsPanelFrame>
  );
};

RunStepsPanel.displayName = 'RunStepsPanel';

const RunStepsPanelSkeleton = () => {
  if (!readOpen()) {
    return null;
  }
  return (
    <RunStepsPanelFrame failedOnly={readFailedOnly()} loading>
      <SkeletonRows />
    </RunStepsPanelFrame>
  );
};

RunStepsPanelSkeleton.displayName = 'RunStepsPanelSkeleton';

export { RunStepsPanel, RunStepsPanelSkeleton };

function readOpen(): boolean {
  return localStorage.getItem(OPEN_KEY) !== 'closed';
}

function readFailedOnly(): boolean {
  return localStorage.getItem(FAILED_ONLY_KEY) === 'true';
}

const RunStepsPanelFrame = ({
  failedOnly,
  loading = false,
  onFailedOnlyChange,
  onClose,
  children,
}: {
  failedOnly: boolean;
  loading?: boolean;
  onFailedOnlyChange?: (value: boolean) => void;
  onClose?: () => void;
  children: React.ReactNode;
}) => (
  <div
    data-run-steps-panel
    className="flex max-h-[calc(100dvh-14rem)] w-[272px] flex-col overflow-hidden rounded-md border border-gray-6 bg-gray-1 shadow-xs"
  >
    <div className="flex h-11 shrink-0 items-center justify-between border-b border-gray-6 pr-2 pl-3.5">
      <span className="text-sm font-medium text-gray-12">{t('Steps')}</span>
      <div className="flex items-center gap-2.5">
        <label className="flex items-center gap-1.5 text-xs text-gray-11">
          {t('Failed only')}
          <Switch
            size="sm"
            checked={failedOnly}
            disabled={loading}
            onCheckedChange={onFailedOnlyChange}
          />
        </label>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('Close steps')}
          disabled={loading}
          onClick={onClose}
          className="text-gray-11"
        >
          <PanelLeftClose className="size-4" />
        </Button>
      </div>
    </div>
    {children}
  </div>
);

const SkeletonRows = () => (
  <div className="flex flex-col gap-0.5 p-1.5">
    {SKELETON_WIDTHS.map((width) => (
      <div key={width} className="flex h-11 items-center gap-1.5 pr-2 pl-5">
        <Skeleton className="size-3.75 shrink-0 rounded-full" />
        <div className="flex grow flex-col gap-1.5 pl-0.5">
          <Skeleton className={cn('h-2.5 rounded-full', width)} />
          <Skeleton className="h-2 w-12 rounded-full" />
        </div>
        <Skeleton className="h-2 w-9 rounded-full" />
      </div>
    ))}
  </div>
);

const RunStepRowButton = ({
  row,
  selected,
  stepNumber,
  onClick,
  ref,
}: {
  row: RunStepRow;
  selected: boolean;
  stepNumber: number | undefined;
  onClick: () => void;
  ref?: React.Ref<HTMLButtonElement>;
}) => {
  const isStep = row.kind === 'step';
  const hasChevron =
    row.kind !== 'step' || (row.loop !== undefined && row.loop.total > 0);
  const expanded = row.kind === 'step' ? row.loop !== undefined : row.expanded;
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-current={selected || undefined}
      aria-expanded={row.kind === 'step' ? undefined : row.expanded}
      style={{ paddingLeft: ROW_START + row.depth * ROW_INDENT }}
      className={cn(
        'flex w-full shrink-0 items-center gap-1.5 rounded-md pr-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent-9',
        isStep ? 'h-11' : 'h-8',
        selected ? 'bg-accent-3' : 'hover:bg-gray-3',
      )}
    >
      <span className="flex size-3.5 shrink-0 items-center justify-center text-gray-11">
        {hasChevron && <Chevron className="size-3.5" />}
      </span>
      <StatusIcon status={row.kind === 'others' ? undefined : row.status} />
      <span className="flex min-w-0 grow flex-col gap-px pl-0.5">
        {row.kind === 'step' && (
          <StepLabel
            step={row.step}
            stepNumber={stepNumber ?? 0}
            loop={row.loop}
          />
        )}
        {row.kind === 'iteration' && (
          <span
            className={cn(
              'truncate text-sm',
              row.status === StepOutputStatus.FAILED
                ? 'text-danger-11'
                : 'text-gray-12',
            )}
          >
            {t('Iteration {index}', { index: row.index + 1 })}
          </span>
        )}
        {row.kind === 'others' && (
          <span className="truncate text-sm text-gray-11">
            {t(
              '{count, plural, =1 {1 other iteration} other {# other iterations}}',
              { count: row.count },
            )}
          </span>
        )}
      </span>
      <span className="w-13 shrink-0 text-right text-xs text-gray-11 tabular-nums">
        {row.kind !== 'others' &&
          row.duration !== undefined &&
          formatUtils.formatDuration(row.duration, true)}
      </span>
    </button>
  );
};

const StepLabel = ({
  step,
  stepNumber,
  loop,
}: {
  step: Step;
  stepNumber: number;
  loop: { total: number; failed: number } | undefined;
}) => {
  const { stepMetadata } = stepsHooks.useStepMetadata({ step });
  const name = `${stepNumber}. ${step.displayName}`;
  return (
    <>
      <TextWithTooltip tooltipMessage={name}>
        <div className="text-sm text-gray-12">{name}</div>
      </TextWithTooltip>
      <span className="truncate text-xs text-gray-11">
        {loop ? (
          <>
            {t('{count, plural, =1 {1 iteration} other {# iterations}}', {
              count: loop.total,
            })}
            {loop.failed > 0 && (
              <>
                {' · '}
                <span className="font-medium text-danger-11">
                  {t('{count} failed', { count: loop.failed })}
                </span>
              </>
            )}
          </>
        ) : (
          stepMetadata?.displayName
        )}
      </span>
    </>
  );
};

const StatusIcon = ({ status }: { status: IterationStatus | undefined }) => {
  switch (status) {
    case StepOutputStatus.FAILED:
      return <CircleX className="size-3.75 shrink-0 text-danger-9" />;
    case StepOutputStatus.RUNNING:
      return (
        <LoaderCircle className="size-3.75 shrink-0 animate-spin text-accent-9" />
      );
    case StepOutputStatus.PAUSED:
      return <PauseCircle className="size-3.75 shrink-0 text-warning-9" />;
    default:
      return <CircleCheck className="size-3.75 shrink-0 text-success-9" />;
  }
};

const OPEN_KEY = 'ap.builder.runStepsPanelOpen';
const FAILED_ONLY_KEY = 'ap.builder.runStepsFailedOnly';
const ROW_START = 4;
const ROW_INDENT = 14;
const SKELETON_WIDTHS = ['w-21', 'w-26', 'w-24', 'w-19'];
