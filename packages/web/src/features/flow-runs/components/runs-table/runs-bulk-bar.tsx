import { FlowRunStatus, isFailedState } from '@activepieces/shared';
import { t } from 'i18next';
import {
  Archive,
  ChevronDown,
  CircleStop,
  Redo,
  RotateCw,
  Sparkles,
  X,
} from 'lucide-react';

import { MessageTooltip } from '@/components/custom/message-tooltip';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { RunActionKind } from './run-action-dialog';
import { RunsSelection, SelectedRow } from './runs-selection';

export function RunsBulkBar({
  selection,
  rows,
  canSelectAll,
  canWriteRun,
  onSelectAll,
  onClear,
  onAction,
  onAskAssistant,
}: RunsBulkBarProps) {
  const allFailed =
    rows.length > 0 && rows.every((row) => isFailedState(row.status));
  const allCancellable =
    rows.length > 0 &&
    rows.every(
      (row) =>
        row.status === FlowRunStatus.PAUSED ||
        row.status === FlowRunStatus.QUEUED,
    );

  const anyTooLarge = rows.some(
    (row) => row.status === FlowRunStatus.LOG_SIZE_EXCEEDED,
  );

  return (
    <div
      role="toolbar"
      aria-label={t('Selected runs')}
      className="flex min-h-14 flex-wrap items-center gap-2 bg-gray-2 py-3 pr-4 pl-2.5 md:pr-6 md:pl-4.5"
    >
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t('Clear selection')}
        onClick={onClear}
      >
        <X />
      </Button>
      <span className="text-sm font-medium text-gray-12 tabular-nums">
        {selectionLabel(selection)}
      </span>
      {canSelectAll && (
        <Button variant="link" size="sm" onClick={onSelectAll}>
          {t('Select all matching runs')}
        </Button>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {onAskAssistant && (
          <Button variant="outline" size="sm" onClick={onAskAssistant}>
            <Sparkles />
            {t('Ask Assistant')}
          </Button>
        )}
        <PermissionNeededTooltip hasPermission={canWriteRun}>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild disabled={!canWriteRun}>
              <Button variant="outline" size="sm" disabled={!canWriteRun}>
                <RotateCw />
                {t('Retry')}
                <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onAction('retry-latest')}>
                <RotateCw />
                {t('On latest version')}
              </DropdownMenuItem>
              <MessageTooltip
                message={
                  anyTooLarge
                    ? t(
                        'Runs whose data was too large can only be retried on the latest version',
                      )
                    : t('Only failed runs can be retried from failed step')
                }
                isDisabled={!allFailed}
              >
                <DropdownMenuItem
                  disabled={!allFailed}
                  onSelect={() => onAction('retry-failed-step')}
                >
                  <Redo />
                  {t('From failed step')}
                </DropdownMenuItem>
              </MessageTooltip>
            </DropdownMenuContent>
          </DropdownMenu>
        </PermissionNeededTooltip>
        <PermissionNeededTooltip hasPermission={canWriteRun}>
          <MessageTooltip
            message={t('Only paused or queued runs can be cancelled')}
            isDisabled={canWriteRun && !allCancellable}
          >
            <Button
              variant="outline"
              size="sm"
              disabled={!canWriteRun || !allCancellable}
              onClick={() => onAction('cancel')}
            >
              <CircleStop />
              {t('Cancel runs')}
            </Button>
          </MessageTooltip>
        </PermissionNeededTooltip>
        <PermissionNeededTooltip hasPermission={canWriteRun}>
          <Button
            variant="outline"
            size="sm"
            disabled={!canWriteRun}
            onClick={() => onAction('archive')}
          >
            <Archive />
            {t('Archive runs')}
          </Button>
        </PermissionNeededTooltip>
      </div>
    </div>
  );
}

function selectionLabel(selection: RunsSelection): string {
  if (selection.mode === 'some') {
    return t('{count} selected', { count: selection.rows.length });
  }
  return selection.excluded.length > 0
    ? t('All matching runs except {count}', {
        count: selection.excluded.length,
      })
    : t('All matching runs');
}

type RunsBulkBarProps = {
  selection: RunsSelection;
  rows: SelectedRow[];
  canSelectAll: boolean;
  canWriteRun: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onAction: (kind: RunActionKind) => void;
  onAskAssistant?: () => void;
};
