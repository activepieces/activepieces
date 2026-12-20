import {
  BreakingChangeImpact,
  isNil,
  MarkdownVariant,
  UpgradeItemStatus,
  UpgradeReport,
  UpgradeReportItem,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronRight } from 'lucide-react';

import { SettingsPanel } from '@/app/components/admin';
import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { ApMarkdown } from '@/components/custom/markdown';
import { StatusBadge } from '@/components/custom/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { cn } from '@/lib/utils';

import { upgradesMutations } from '../lib/upgrades-hooks';
import { upgradesUtils } from '../lib/upgrades-utils';

export function ReviewList({
  report,
  breakingChanges,
  openItemId,
  onOpenItemChange,
}: ReviewListProps) {
  const hasNewer = report.target !== report.runningTag;
  return (
    <SettingsPanel
      title={
        hasNewer
          ? t('Breaking changes between {running} and {target}', {
              running: report.runningTag,
              target: report.target,
            })
          : t('Breaking changes')
      }
      description={
        hasNewer
          ? t(
              'Every breaking change in these releases, most severe first. Checks that tell which ones apply to this instance come next.',
            )
          : undefined
      }
      flush
    >
      {breakingChanges.length === 0 ? (
        <p
          data-testid="upgrades-no-breaking-changes"
          className="px-5 py-4 text-sm text-gray-11"
        >
          {hasNewer
            ? t('No breaking changes between your version and {target}', {
                target: report.target,
              })
            : t('Nothing to review until a newer release comes out.')}
        </p>
      ) : (
        breakingChanges.map((breakingChange) => (
          <ReviewRow
            key={breakingChange.itemId}
            breakingChange={breakingChange}
            open={openItemId === breakingChange.itemId}
            onOpenChange={(open) =>
              onOpenItemChange(open ? breakingChange.itemId : null)
            }
          />
        ))
      )}
    </SettingsPanel>
  );
}

function ReviewRow({
  breakingChange,
  open,
  onOpenChange,
}: {
  breakingChange: UpgradeReportItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const steps = upgradesUtils.whatYouNeedToDo({
    body: breakingChange.body ?? '',
  });
  const { mutate: setStatus, isPending } = upgradesMutations.useSetItemStatus();
  return (
    <Collapsible
      id={upgradesUtils.itemElementId({ itemId: breakingChange.itemId })}
      data-testid="upgrades-review-row"
      open={open}
      onOpenChange={onOpenChange}
      className={cn(!isNil(breakingChange.itemStatus) && 'bg-gray-2')}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex min-w-0 flex-1 basis-60 items-center gap-2 text-left"
          >
            <ChevronRight
              aria-hidden
              className={cn(
                'size-4 shrink-0 text-gray-11 transition-transform',
                open && 'rotate-90',
              )}
            />
            <span className="min-w-0 text-sm font-medium text-gray-12">
              {breakingChange.title}
            </span>
          </button>
        </CollapsibleTrigger>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-11">{breakingChange.release}</span>
          {breakingChange.impact && (
            <ImpactBadge impact={breakingChange.impact} />
          )}
          {breakingChange.itemStatus ? (
            <>
              <StatusBadge
                status={breakingChange.itemStatus.status}
                text={ITEM_STATUS_LABEL[breakingChange.itemStatus.status]()}
              />
              <Button
                {...adminControl(AdminControl.UPGRADES_ITEM_REOPEN_RUN)}
                variant="ghost"
                size="sm"
                disabled={isPending}
                onClick={() =>
                  setStatus({ itemId: breakingChange.itemId, status: null })
                }
              >
                {t('Reopen')}
              </Button>
            </>
          ) : (
            ITEM_ACTIONS.map(({ status, control, variant }) => (
              <Button
                key={status}
                {...adminControl(control)}
                variant={variant}
                size="sm"
                disabled={isPending}
                onClick={() =>
                  setStatus({ itemId: breakingChange.itemId, status })
                }
              >
                {ITEM_STATUS_LABEL[status]()}
              </Button>
            ))
          )}
        </div>
      </div>
      <CollapsibleContent className="flex flex-col gap-2 px-5 pb-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-gray-11">
            {t('What you need to do')}
          </p>
          <CopyButton
            {...adminControl(AdminControl.UPGRADES_ITEM_STEPS_COPY)}
            value={steps}
            variant="ghost"
            size="sm"
          />
        </div>
        <div className="min-w-0 overflow-x-auto">
          <ApMarkdown
            markdown={steps}
            variant={MarkdownVariant.BORDERLESS}
            literal
          />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ImpactBadge({ impact }: { impact: BreakingChangeImpact }) {
  const { label, variant } = IMPACT_LOOK[impact];
  return <Badge variant={variant}>{label()}</Badge>;
}

const ITEM_STATUS_LABEL: Record<UpgradeItemStatus, () => string> = {
  [UpgradeItemStatus.DONE]: () => t('Done'),
  [UpgradeItemStatus.NOT_APPLICABLE]: () => t('Not applicable'),
};

const ITEM_ACTIONS = [
  {
    status: UpgradeItemStatus.DONE,
    control: AdminControl.UPGRADES_ITEM_DONE_RUN,
    variant: 'outline',
  },
  {
    status: UpgradeItemStatus.NOT_APPLICABLE,
    control: AdminControl.UPGRADES_ITEM_NOT_APPLICABLE_RUN,
    variant: 'ghost',
  },
] as const;

const IMPACT_LOOK: Record<
  BreakingChangeImpact,
  {
    label: () => string;
    variant: 'destructive' | 'warning' | 'secondary';
  }
> = {
  [BreakingChangeImpact.BLOCKS_UPGRADE]: {
    label: () => t('Blocks upgrade'),
    variant: 'destructive',
  },
  [BreakingChangeImpact.FLOWS_FAIL]: {
    label: () => t('Flows fail'),
    variant: 'destructive',
  },
  [BreakingChangeImpact.FLOWS_MAY_FAIL]: {
    label: () => t('Flows may fail'),
    variant: 'warning',
  },
  [BreakingChangeImpact.BEHAVIOR_CHANGES]: {
    label: () => t('Behavior changes'),
    variant: 'secondary',
  },
  [BreakingChangeImpact.FEATURE_REMOVED]: {
    label: () => t('Feature removed'),
    variant: 'secondary',
  },
};

type ReviewListProps = {
  report: UpgradeReport;
  breakingChanges: UpgradeReportItem[];
  openItemId: string | null;
  onOpenItemChange: (itemId: string | null) => void;
};
