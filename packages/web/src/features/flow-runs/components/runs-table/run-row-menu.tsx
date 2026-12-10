import { isNil } from '@activepieces/core-utils';
import {
  FlowRun,
  FlowRunStatus,
  isFailedState,
  isFlowRunStateTerminal,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  Archive,
  CircleStop,
  Ellipsis,
  Redo,
  RotateCw,
  Workflow,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { authenticationSession } from '@/lib/authentication-session';

import { RunActionKind } from './run-action-dialog';

export function RunRowMenu({
  run,
  canWriteRun,
  canReadFlow,
  onAction,
}: RunRowMenuProps) {
  const canRetry = isFlowRunStateTerminal({
    status: run.status,
    ignoreInternalError: false,
  });
  const canCancel =
    run.status === FlowRunStatus.PAUSED || run.status === FlowRunStatus.QUEUED;
  const canArchive = isNil(run.archivedAt);

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('Run actions')}
          onClick={(e) => e.stopPropagation()}
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-52"
        onClick={(e) => e.stopPropagation()}
      >
        {canRetry && (
          <PermissionNeededTooltip hasPermission={canWriteRun}>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger
                disabled={!canWriteRun}
                className="data-[disabled]:opacity-50"
              >
                <RotateCw />
                {t('Retry')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem onSelect={() => onAction('retry-latest')}>
                  <RotateCw />
                  {t('On latest version')}
                </DropdownMenuItem>
                {isFailedState(run.status) && (
                  <DropdownMenuItem
                    onSelect={() => onAction('retry-failed-step')}
                  >
                    <Redo />
                    {t('From failed step')}
                  </DropdownMenuItem>
                )}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </PermissionNeededTooltip>
        )}
        {canCancel && (
          <PermissionNeededTooltip hasPermission={canWriteRun}>
            <DropdownMenuItem
              disabled={!canWriteRun}
              onSelect={() => onAction('cancel')}
            >
              <CircleStop />
              {t('Cancel run')}
            </DropdownMenuItem>
          </PermissionNeededTooltip>
        )}
        <PermissionNeededTooltip hasPermission={canReadFlow}>
          <DropdownMenuItem disabled={!canReadFlow} asChild>
            <Link
              to={authenticationSession.appendProjectRoutePrefix(
                `/flows/${run.flowId}`,
              )}
            >
              <Workflow />
              {t('Open flow')}
            </Link>
          </DropdownMenuItem>
        </PermissionNeededTooltip>
        {canArchive && (
          <>
            <DropdownMenuSeparator />
            <PermissionNeededTooltip hasPermission={canWriteRun}>
              <DropdownMenuItem
                disabled={!canWriteRun}
                onSelect={() => onAction('archive')}
              >
                <Archive />
                {t('Archive run')}
              </DropdownMenuItem>
            </PermissionNeededTooltip>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type RunRowMenuProps = {
  run: FlowRun;
  canWriteRun: boolean;
  canReadFlow: boolean;
  onAction: (kind: RunActionKind) => void;
};
