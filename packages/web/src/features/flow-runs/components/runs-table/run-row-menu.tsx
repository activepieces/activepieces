import { isNil } from '@activepieces/core-utils';
import { FlowRun, FlowRunStatus, isFailedState } from '@activepieces/shared';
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

import { MessageTooltip } from '@/components/custom/message-tooltip';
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
import {
  FixWithAssistantMenuItem,
  useCanFixWithAssistant,
} from '@/features/flow-runs/components/fix-with-assistant';
import { flowRunUtils } from '@/features/flow-runs/utils/flow-run-utils';
import { authenticationSession } from '@/lib/authentication-session';

import { RunActionKind } from './run-action-dialog';

export function RunRowMenu({
  run,
  canWriteRun,
  canReadFlow,
  onAction,
}: RunRowMenuProps) {
  const canRetry = flowRunUtils.isBadgedFailed(run.status);
  const canRetryFromFailedStep = isFailedState(run.status);
  const canCancel =
    run.status === FlowRunStatus.PAUSED || run.status === FlowRunStatus.QUEUED;
  const canArchive = isNil(run.archivedAt);
  const canFix = useCanFixWithAssistant(run);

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
        <FixWithAssistantMenuItem run={run} />
        {canFix && <DropdownMenuSeparator />}
        {canRetry && (
          <PermissionNeededTooltip hasPermission={canWriteRun}>
            {canWriteRun ? (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <RotateCw />
                  {t('Retry')}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuItem onSelect={() => onAction('retry-latest')}>
                    <RotateCw />
                    {t('On latest version')}
                  </DropdownMenuItem>
                  <MessageTooltip
                    message={t(
                      'Run data was too large, so this run can only be retried on the latest version',
                    )}
                    isDisabled={!canRetryFromFailedStep}
                  >
                    <DropdownMenuItem
                      aria-disabled={!canRetryFromFailedStep || undefined}
                      className={DISABLED_ITEM}
                      onSelect={(e) =>
                        canRetryFromFailedStep
                          ? onAction('retry-failed-step')
                          : e.preventDefault()
                      }
                    >
                      <Redo />
                      {t('From failed step')}
                    </DropdownMenuItem>
                  </MessageTooltip>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : (
              <DropdownMenuItem aria-disabled className={DISABLED_ITEM}>
                <RotateCw />
                {t('Retry')}
              </DropdownMenuItem>
            )}
          </PermissionNeededTooltip>
        )}
        {canCancel && (
          <PermissionNeededTooltip hasPermission={canWriteRun}>
            <DropdownMenuItem
              aria-disabled={!canWriteRun || undefined}
              className={DISABLED_ITEM}
              onSelect={(e) =>
                canWriteRun ? onAction('cancel') : e.preventDefault()
              }
            >
              <CircleStop />
              {t('Cancel run')}
            </DropdownMenuItem>
          </PermissionNeededTooltip>
        )}
        <PermissionNeededTooltip hasPermission={canReadFlow}>
          {canReadFlow ? (
            <DropdownMenuItem asChild>
              <Link
                to={authenticationSession.appendProjectRoutePrefix(
                  `/flows/${run.flowId}`,
                )}
              >
                <Workflow />
                {t('Open flow')}
              </Link>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem aria-disabled className={DISABLED_ITEM}>
              <Workflow />
              {t('Open flow')}
            </DropdownMenuItem>
          )}
        </PermissionNeededTooltip>
        {canArchive && (
          <>
            <DropdownMenuSeparator />
            <PermissionNeededTooltip hasPermission={canWriteRun}>
              <DropdownMenuItem
                aria-disabled={!canWriteRun || undefined}
                className={DISABLED_ITEM}
                onSelect={(e) =>
                  canWriteRun ? onAction('archive') : e.preventDefault()
                }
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

const DISABLED_ITEM =
  'aria-disabled:cursor-not-allowed aria-disabled:opacity-50';

type RunRowMenuProps = {
  run: FlowRun;
  canWriteRun: boolean;
  canReadFlow: boolean;
  onAction: (kind: RunActionKind) => void;
};
