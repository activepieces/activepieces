import { isNil } from '@activepieces/core-utils';
import {
  FlowRunStatus,
  flowStructureUtil,
  isFlowRunStateTerminal,
  Step,
  StepOutputStatus,
} from '@activepieces/shared';
import { useReactFlow, useStoreApi } from '@xyflow/react';
import { t } from 'i18next';
import {
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { StepStatusIcon } from '@/features/flow-runs';
import { stepsHooks } from '@/features/pieces';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { useBuilderStateContext } from '../builder-hooks';
import { flowCanvasHooks } from '../flow-canvas/hooks';
import { revealViewportUtils } from '../flow-canvas/utils/reveal-viewport';

import { getStatusLabel } from './loop-iteration-input';
import { IterationStatus, loopIterationUtils } from './loop-iteration-utils';
import {
  ITERATIONS_PAGE_SIZE,
  LoopPosition,
  RUN_STEPS_PANEL,
  RunStepRow,
  runStepsUtils,
} from './run-steps-utils';

const RunStepsPanel = () => {
  const [
    run,
    trigger,
    loopsIndexes,
    selectedStep,
    showLoopPosition,
    open,
    setOpen,
    setShown,
  ] = useBuilderStateContext((state) => [
    state.run,
    state.flowVersion.trigger,
    state.loopsIndexes,
    state.selectedStep,
    state.showLoopPosition,
    state.isRunStepsPanelOpen,
    state.setRunStepsPanelOpen,
    state.setRunStepsPanelShown,
  ]);
  const [failedOnly, setFailedOnly] = useState(
    runStepsUtils.preferences.readFailedOnly,
  );
  const [othersShown, setOthersShown] = useState<Record<string, number>>({});
  const [collapsed, setCollapsed] = useState({
    at: loopsIndexes,
    keys: new Array<string>(),
  });
  const collapsedRows = useMemo(
    () => (collapsed.at === loopsIndexes ? collapsed.keys : []),
    [collapsed, loopsIndexes],
  );
  const showStep = flowCanvasHooks.useShowFailure();
  const { getViewport, setViewport } = useReactFlow();
  const flowStore = useStoreApi();
  const trackShown = useCallback(
    (panel: HTMLElement | null) => setShown(panel !== null),
    [setShown],
  );
  const allSteps = useMemo(
    () => flowStructureUtil.getAllSteps(trigger),
    [trigger],
  );
  const stepNumbers = useMemo(
    () => new Map(allSteps.map((step, index) => [step.name, index + 1])),
    [allSteps],
  );
  const steps = run?.steps;
  const rows = useMemo(
    () =>
      runStepsUtils.buildRows({
        allSteps,
        steps: steps ?? {},
        loopsIndexes,
        failedOnly,
        othersShown,
        collapsedRows,
      }),
    [allSteps, steps, loopsIndexes, failedOnly, othersShown, collapsedRows],
  );
  const isLive =
    !isNil(run) &&
    !isFlowRunStateTerminal({ status: run.status, ignoreInternalError: false });
  const selectedRowKey = rows.find(
    (row) => row.kind === 'step' && row.step.name === selectedStep,
  )?.key;
  const scrolledToRow = useRef<string | undefined>(undefined);
  const scrollSelectedIntoView = useCallback(
    (row: HTMLElement | null) => {
      if (row && !isLive && scrolledToRow.current !== selectedRowKey) {
        scrolledToRow.current = selectedRowKey;
        row.scrollIntoView({ block: 'nearest' });
      }
    },
    [selectedRowKey, isLive],
  );

  if (!run) {
    return null;
  }

  function changeOpen(value: boolean) {
    const inset = revealViewportUtils.stepsPanelInset({
      isPanelShown: true,
      canvasWidth: flowStore.getState().width,
    });
    const viewport = getViewport();
    setViewport(
      { ...viewport, x: viewport.x + (value ? inset : -inset) },
      { duration: 300 },
    );
    setOpen(value);
  }

  function changeFailedOnly(value: boolean) {
    runStepsUtils.preferences.saveFailedOnly(value);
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
        <PanelLeftOpen />
        {t('Steps')}
      </Button>
    );
  }

  function showPosition(path: LoopPosition[]) {
    showLoopPosition({
      loopsIndexes: Object.fromEntries(
        path.map((position) => [position.loopName, position.index]),
      ),
      steps: steps ?? {},
    });
  }

  function toggleCollapsed(key: string) {
    setCollapsed({
      at: loopsIndexes,
      keys: collapsedRows.includes(key)
        ? collapsedRows.filter((item) => item !== key)
        : [...collapsedRows, key],
    });
  }

  function onRowClick(row: RunStepRow) {
    switch (row.kind) {
      case 'step': {
        if (row.loop && row.step.name === selectedStep) {
          toggleCollapsed(row.key);
          return;
        }
        showStep({
          failure: {
            stepName: row.step.name,
            loopsIndexes: Object.fromEntries(
              row.path.map((position) => [position.loopName, position.index]),
            ),
          },
          steps: steps ?? {},
        });
        return;
      }
      case 'iteration': {
        if (row.index === (loopsIndexes[row.loopName] ?? 0)) {
          toggleCollapsed(row.key);
          return;
        }
        showPosition([
          ...row.path,
          { loopName: row.loopName, index: row.index },
        ]);
        return;
      }
      case 'others': {
        setOthersShown((shown) => ({
          ...shown,
          [row.key]:
            row.hidden === 0
              ? 0
              : row.count - row.hidden + ITERATIONS_PAGE_SIZE,
        }));
        return;
      }
    }
  }

  const isTerminal = !isLive;
  const hasSteps = Object.keys(steps ?? {}).length > 0;

  return (
    <RunStepsPanelFrame
      ref={trackShown}
      failedOnly={failedOnly}
      onFailedOnlyChange={changeFailedOnly}
      onClose={() => changeOpen(false)}
    >
      {rows.length === 0 && (
        <EmptyRows
          isTerminal={isTerminal}
          hasSteps={hasSteps}
          failedOnly={failedOnly}
          succeeded={run.status === FlowRunStatus.SUCCEEDED}
          onShowAll={() => changeFailedOnly(false)}
        />
      )}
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
                    ? stepNumbers.get(row.step.name)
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
  if (!runStepsUtils.preferences.readOpen()) {
    return null;
  }
  return (
    <RunStepsPanelFrame
      failedOnly={runStepsUtils.preferences.readFailedOnly()}
      loading
    >
      <SkeletonRows />
    </RunStepsPanelFrame>
  );
};

RunStepsPanelSkeleton.displayName = 'RunStepsPanelSkeleton';

export { RunStepsPanel, RunStepsPanelSkeleton };

const EmptyRows = ({
  isTerminal,
  hasSteps,
  failedOnly,
  succeeded,
  onShowAll,
}: {
  isTerminal: boolean;
  hasSteps: boolean;
  failedOnly: boolean;
  succeeded: boolean;
  onShowAll: () => void;
}) => {
  if (!isTerminal && !failedOnly) {
    return <SkeletonRows />;
  }
  if (isTerminal && (!hasSteps || !failedOnly)) {
    return (
      <EmptyMessage
        title={t('No steps to show')}
        detail={hasSteps ? null : t("This run didn't record any step output.")}
      />
    );
  }
  return (
    <EmptyMessage
      title={isTerminal ? t('No failed steps') : t('No failed steps yet')}
      detail={
        succeeded
          ? t('Every step in this run succeeded.')
          : isTerminal
          ? t('The run stopped without a failed step.')
          : null
      }
    >
      <Button variant="link" size="xs" className="mt-2" onClick={onShowAll}>
        {t('Show all steps')}
      </Button>
    </EmptyMessage>
  );
};

const EmptyMessage = ({
  title,
  detail,
  children,
}: {
  title: string;
  detail: string | null;
  children?: React.ReactNode;
}) => (
  <div className="flex flex-col items-center gap-1 px-4 py-5 text-center">
    <span className="text-sm font-medium text-gray-12">{title}</span>
    {detail && <span className="text-xs text-gray-11">{detail}</span>}
    {children}
  </div>
);

const RunStepsPanelFrame = ({
  failedOnly,
  loading = false,
  onFailedOnlyChange,
  onClose,
  children,
  ref,
}: {
  failedOnly: boolean;
  loading?: boolean;
  onFailedOnlyChange?: (value: boolean) => void;
  onClose?: () => void;
  children: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}) => (
  <div
    ref={ref}
    data-run-steps-panel
    role="region"
    aria-label={t('Steps')}
    aria-busy={loading}
    style={{ width: RUN_STEPS_PANEL.width }}
    className="flex min-h-0 flex-col overflow-hidden rounded-md border border-gray-6 bg-gray-1 shadow-xs"
  >
    <div className="flex h-11 shrink-0 items-center justify-between border-b border-gray-6 pr-2 pl-3.5">
      <span className="text-sm font-medium text-gray-12">{t('Steps')}</span>
      <div className="flex items-center gap-2.5">
        <label
          className={cn(
            'flex items-center gap-1.5 text-xs text-gray-11',
            loading && 'opacity-50',
          )}
        >
          {t('Failed only')}
          <Switch
            size="sm"
            checked={failedOnly}
            disabled={loading}
            onCheckedChange={onFailedOnlyChange}
            className="disabled:opacity-100"
          />
        </label>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('Close steps')}
          disabled={loading}
          onClick={onClose}
          className="text-gray-11 disabled:opacity-100"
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
        <Skeleton className="size-4 shrink-0 rounded-full" />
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
  const expandable = row.kind !== 'step' || row.loop !== undefined;
  const expanded =
    row.kind === 'step'
      ? row.loop?.expanded === true
      : row.kind === 'iteration'
      ? row.expanded
      : row.hidden === 0;
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-current={selected || undefined}
      aria-expanded={expandable ? expanded : undefined}
      style={{ paddingLeft: ROW_START + row.depth * ROW_INDENT }}
      className={cn(
        'flex w-full shrink-0 items-center gap-1.5 rounded-md pr-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent-9',
        row.kind === 'step' ? 'h-11' : 'h-8',
        selected ? 'bg-accent-3' : 'hover:bg-gray-3',
      )}
    >
      <span className="flex size-3.5 shrink-0 items-center justify-center text-gray-11">
        {expandable && <Chevron className="size-3.5" />}
      </span>
      <RowStatusIcon status={row.status} />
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
            {row.hidden === 0 || row.hidden === row.count
              ? t(
                  '{count, plural, =1 {1 other iteration} other {# other iterations}}',
                  { count: row.count },
                )
              : t(
                  '{count, plural, =1 {1 more iteration} other {# more iterations}}',
                  { count: row.hidden },
                )}
          </span>
        )}
      </span>
      {row.kind !== 'others' && (
        <span className="w-13 shrink-0 text-right text-xs text-gray-11 tabular-nums">
          {row.duration !== undefined &&
            formatUtils.formatDuration(row.duration, true)}
        </span>
      )}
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
      <TextWithTooltip tooltipMessage={name} side="right">
        <span className="block truncate text-sm text-gray-12">{name}</span>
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

const RowStatusIcon = ({ status }: { status: IterationStatus }) => (
  <span className="flex size-4 shrink-0">
    {status !== loopIterationUtils.NOT_RUN &&
      status !== loopIterationUtils.PARTLY_RUN && (
        <StepStatusIcon status={status} size="4" hideTooltip />
      )}
    <span className="sr-only">
      {getStatusLabel({ status, pending: false })}
    </span>
  </span>
);

const ROW_START = 4;
const ROW_INDENT = 14;
const SKELETON_WIDTHS = ['w-21', 'w-26', 'w-24', 'w-19'];
