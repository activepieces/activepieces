import { isNil } from '@activepieces/core-utils';
import { FlowRun, FlowRunStatus } from '@activepieces/shared';
import { t } from 'i18next';
import { Archive } from 'lucide-react';
import { Link } from 'react-router-dom';

import { FormattedDate } from '@/components/custom/formatted-date';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Checkbox } from '@/components/ui/checkbox';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { RunStatus } from '@/features/flow-runs/components/run-status';
import {
  isTimelineEmpty,
  TimelineBar,
} from '@/features/flow-runs/components/timeline-bar';
import { flowRunUtils } from '@/features/flow-runs/utils/flow-run-utils';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { RunActionKind } from './run-action-dialog';
import { RunRowMenu } from './run-row-menu';
import { RunsSelection, runsSelection } from './runs-selection';

export function RunsList({
  runs,
  isLoading,
  state,
  selection,
  canViewInternalError,
  canWriteRun,
  canReadFlow,
  onSelectionChange,
  onOpenRun,
  onViewError,
  onAction,
}: RunsListProps) {
  const rowProps = (run: FlowRun) => ({
    run,
    selected: runsSelection.isSelected({ selection, runId: run.id }),
    canViewInternalError,
    canWriteRun,
    canReadFlow,
    onToggle: (checked: boolean) =>
      onSelectionChange(runsSelection.toggle({ selection, run, checked })),
    onOpen: (newWindow: boolean) => onOpenRun(run, newWindow),
    onViewError: () => onViewError(run),
    onAction: (kind: RunActionKind) => onAction(run, kind),
  });

  return (
    <>
      <Table className="hidden table-fixed md:table">
        <TableHeader className="border-t-0 bg-transparent">
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn(CHECKBOX_CELL, 'w-12')}>
              <SelectPageCheckbox
                runs={runs}
                selection={selection}
                onSelectionChange={onSelectionChange}
              />
            </TableHead>
            <TableHead className={cn(HEAD, 'w-[42%]')}>{t('Flow')}</TableHead>
            <TableHead className={cn(HEAD, 'w-32')}>{t('Status')}</TableHead>
            <TableHead className={cn(HEAD, '@max-3xl/page:hidden')}>
              {t('Reason')}
            </TableHead>
            <TableHead className={cn(HEAD, 'w-32 text-right')}>
              {t('Started')}
            </TableHead>
            <TableHead
              className={cn(HEAD, 'w-24 text-right @max-4xl/page:hidden')}
            >
              {t('Duration')}
            </TableHead>
            <TableHead className="w-14">
              <span className="sr-only">{t('Actions')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading
            ? SKELETON_ROWS.map((key) => <SkeletonRow key={key} />)
            : runs.map((run) => <RunRow key={run.id} {...rowProps(run)} />)}
          {!isLoading && runs.length === 0 && state && (
            <TableRow className="border-b-0 hover:bg-transparent">
              <TableCell colSpan={7} className="p-0!">
                {state}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <div className="md:hidden">
        {isLoading ? (
          <ul className="border-t border-gray-6">
            {SKELETON_ROWS.map((key) => (
              <li
                key={key}
                className="flex flex-col gap-2 border-b border-gray-6 px-4 py-3"
              >
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-1/3" />
              </li>
            ))}
          </ul>
        ) : runs.length === 0 ? (
          <div className="border-t border-gray-6">{state}</div>
        ) : (
          <>
            <label className="flex h-9 items-center gap-3 border-t border-gray-6 pr-2 pl-4 text-xs text-gray-11">
              <SelectPageCheckbox
                runs={runs}
                selection={selection}
                onSelectionChange={onSelectionChange}
              />
              {t('Select shown runs')}
            </label>
            <ul className="border-t border-gray-6">
              {runs.map((run) => (
                <RunCard key={run.id} {...rowProps(run)} />
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

function SelectPageCheckbox({
  runs,
  selection,
  onSelectionChange,
}: Pick<RunsListProps, 'runs' | 'selection' | 'onSelectionChange'>) {
  return (
    <Checkbox
      aria-label={t('Select shown runs')}
      checked={runsSelection.pageState({ selection, runs })}
      disabled={runs.length === 0}
      onCheckedChange={(checked) =>
        onSelectionChange(
          runsSelection.selectPage({
            selection,
            runs,
            checked: checked === true,
          }),
        )
      }
    />
  );
}

function RunRow(props: RowProps) {
  const { run, selected, onToggle, onOpen } = props;
  return (
    <TableRow
      data-state={selected ? 'selected' : undefined}
      className="h-11 cursor-pointer hover:bg-gray-2 data-[state=selected]:bg-accent-3"
      onClick={(e) => {
        if (isFromControl(e.target)) return;
        onOpen(e.ctrlKey || e.metaKey);
      }}
      onAuxClick={(e) => {
        if (e.button !== 1 || isFromControl(e.target)) return;
        onOpen(true);
      }}
    >
      <TableCell className={CHECKBOX_CELL}>
        <Checkbox
          aria-label={t('Select run')}
          checked={selected}
          onCheckedChange={(checked) => onToggle(checked === true)}
        />
      </TableCell>
      <TableCell className={CELL}>
        <FlowName run={run} />
      </TableCell>
      <TableCell className={CELL}>
        <RunStatus status={run.status} />
      </TableCell>
      <TableCell className={cn(CELL, '@max-3xl/page:hidden')}>
        <Reason {...props} />
      </TableCell>
      <TableCell className={cn(CELL, 'text-right text-gray-11 tabular-nums')}>
        <FormattedDate date={new Date(run.created ?? Date.now())} />
      </TableCell>
      <TableCell
        className={cn(
          CELL,
          'text-right text-gray-11 tabular-nums @max-4xl/page:hidden',
        )}
      >
        <Duration run={run} />
      </TableCell>
      <TableCell className="py-0 pr-4 last:pr-4 text-right">
        <RunRowMenu
          run={run}
          canWriteRun={props.canWriteRun}
          canReadFlow={props.canReadFlow}
          onAction={props.onAction}
        />
      </TableCell>
    </TableRow>
  );
}

function RunCard(props: RowProps) {
  const { run, selected, onToggle, onOpen } = props;
  return (
    <li
      data-state={selected ? 'selected' : undefined}
      className="flex cursor-pointer gap-3 border-b border-gray-6 py-3 pr-2 pl-4 data-[state=selected]:bg-accent-3"
      onClick={(e) => {
        if (isFromControl(e.target)) return;
        onOpen(e.ctrlKey || e.metaKey);
      }}
    >
      <div className="flex h-7 shrink-0 items-center">
        <Checkbox
          aria-label={t('Select run')}
          checked={selected}
          onCheckedChange={(checked) => onToggle(checked === true)}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-h-7 min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">
            <FlowName run={run} />
          </div>
          <RunRowMenu
            run={run}
            canWriteRun={props.canWriteRun}
            canReadFlow={props.canReadFlow}
            onAction={props.onAction}
          />
        </div>
        <div className="flex min-w-0 items-center gap-2 text-xs text-gray-11 tabular-nums">
          <RunStatus status={run.status} />
          <FormattedDate date={new Date(run.created ?? Date.now())} />
          {run.finishTime && <span aria-hidden>·</span>}
          <Duration run={run} />
        </div>
        <Reason {...props} />
      </div>
    </li>
  );
}

function FlowName({ run }: { run: FlowRun }) {
  const name = run.flowVersion?.displayName || t('Untitled');
  return (
    <div className="flex min-w-0 items-center gap-2">
      {!isNil(run.archivedAt) && (
        <Archive
          aria-label={t('Archived')}
          className="size-4 shrink-0 text-gray-11"
        />
      )}
      <TextWithTooltip tooltipMessage={name}>
        <Link
          to={authenticationSession.appendProjectRoutePrefix(`/runs/${run.id}`)}
          className="block min-w-0 text-sm leading-5 font-medium break-words text-gray-12 outline-offset-2 line-clamp-2"
        >
          {name}
        </Link>
      </TextWithTooltip>
    </div>
  );
}

function Reason({ run, canViewInternalError, onViewError }: RowProps) {
  const reason = flowRunUtils.getRunReason(run);
  if (!reason) {
    return null;
  }
  const hasDetail =
    !isNil(run.failedStep?.message) ||
    (run.status === FlowRunStatus.INTERNAL_ERROR &&
      isNil(run.failedStep) &&
      canViewInternalError);
  const text = (
    <TextWithTooltip tooltipMessage={reason}>
      <span className="block min-w-0 text-sm leading-5 break-words text-gray-11 line-clamp-2">
        {reason}
      </span>
    </TextWithTooltip>
  );
  if (!hasDetail) {
    return text;
  }
  return (
    <button
      type="button"
      aria-label={t('View error: {reason}', { reason })}
      className="flex max-w-full min-w-0 rounded-sm text-left underline-offset-2 hover:underline"
      onClick={(e) => {
        e.stopPropagation();
        onViewError();
      }}
    >
      {text}
    </button>
  );
}

function Duration({ run }: { run: FlowRun }) {
  if (!run.startTime || !run.finishTime) {
    return null;
  }
  const duration =
    new Date(run.finishTime).getTime() - new Date(run.startTime).getTime();
  const label = <span>{formatUtils.formatDuration(duration, true)}</span>;
  if (isTimelineEmpty(run.timeline)) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{label}</TooltipTrigger>
        <TooltipContent>{t('Time spent waiting to start')}</TooltipContent>
      </Tooltip>
    );
  }
  return (
    <HoverCard openDelay={300} closeDelay={100}>
      <HoverCardTrigger asChild>{label}</HoverCardTrigger>
      <HoverCardContent className="w-[28rem] p-3">
        <TimelineBar timeline={run.timeline} />
      </HoverCardContent>
    </HoverCard>
  );
}

function SkeletonRow() {
  return (
    <TableRow className="h-11 hover:bg-transparent">
      <TableCell className={CHECKBOX_CELL}>
        <Skeleton className="size-4" />
      </TableCell>
      <TableCell className={CELL}>
        <Skeleton className="h-4 w-3/4" />
      </TableCell>
      <TableCell className={CELL}>
        <Skeleton className="h-5 w-20 rounded-full" />
      </TableCell>
      <TableCell className={CELL}>
        <Skeleton className="h-4 w-1/2" />
      </TableCell>
      <TableCell className={CELL}>
        <Skeleton className="ml-auto h-4 w-16" />
      </TableCell>
      <TableCell className={CELL}>
        <Skeleton className="ml-auto h-4 w-12" />
      </TableCell>
      <TableCell />
    </TableRow>
  );
}

function isFromControl(target: EventTarget): boolean {
  return (
    target instanceof Element &&
    !!target.closest(
      'a, button, input, label, [role="menuitem"], [role="checkbox"]',
    )
  );
}

const CHECKBOX_CELL =
  'w-12 py-0 first:pl-6 [&:has([role=checkbox])]:pl-6 [&:has([role=checkbox])]:pr-2';
const HEAD = 'px-3 text-xs font-medium text-gray-11';
const CELL = 'px-3 py-0';
const SKELETON_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

type RowProps = {
  run: FlowRun;
  selected: boolean;
  canViewInternalError: boolean;
  canWriteRun: boolean;
  canReadFlow: boolean;
  onToggle: (checked: boolean) => void;
  onOpen: (newWindow: boolean) => void;
  onViewError: () => void;
  onAction: (kind: RunActionKind) => void;
};

type RunsListProps = {
  runs: FlowRun[];
  isLoading: boolean;
  state: React.ReactNode;
  selection: RunsSelection;
  canViewInternalError: boolean;
  canWriteRun: boolean;
  canReadFlow: boolean;
  onSelectionChange: (selection: RunsSelection) => void;
  onOpenRun: (run: FlowRun, newWindow: boolean) => void;
  onViewError: (run: FlowRun) => void;
  onAction: (run: FlowRun, kind: RunActionKind) => void;
};
