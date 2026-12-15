import {
  UpgradeReport,
  UpgradeReportItem,
  UpgradeReportItemStatus,
  UpgradeReviewReason,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronRight } from 'lucide-react';
import { ReactNode, useState } from 'react';

import { adminSurface, SettingsPanel } from '@/app/components/admin';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { cn } from '@/lib/utils';

import { upgradesUtils } from '../lib/upgrades-utils';

import { BreakingChangeRow } from './report-row';

export function NeedsReviewCard({
  breakingChanges,
  openItemId,
  onOpenItemChange,
}: BreakingChangesProps) {
  if (breakingChanges.length === 0) {
    return null;
  }
  return (
    <section
      aria-labelledby="upgrades-needs-review-title"
      data-testid="upgrades-needs-review"
      className={cn(adminSurface.card, 'flex flex-col')}
    >
      <header className="flex flex-col gap-0.5 border-b px-4 py-4 sm:px-5">
        <h2
          id="upgrades-needs-review-title"
          className="text-sm font-semibold text-gray-12"
        >
          {t('Needs your review')}
        </h2>
        <p className="text-sm text-gray-11 text-pretty">
          {t(
            'No check could tell whether these apply here. Read each one and mark it.',
          )}
        </p>
      </header>
      <div className={cn('flex flex-col divide-y', adminSurface.divider)}>
        {breakingChanges.map((breakingChange) => (
          <BreakingChangeRow
            key={breakingChange.itemId}
            breakingChange={breakingChange}
            reason={reviewReason({ breakingChange })}
            open={openItemId === breakingChange.itemId}
            onOpenChange={(open) =>
              onOpenItemChange(open ? breakingChange.itemId : null)
            }
          />
        ))}
      </div>
    </section>
  );
}

export function NotFoundSection({
  report,
  breakingChanges,
  openItemId,
  onOpenItemChange,
}: BreakingChangesProps & { report: UpgradeReport }) {
  const [open, setOpen] = useState(false);
  const holdsOpenItem = breakingChanges.some(
    (breakingChange) => breakingChange.itemId === openItemId,
  );
  if (breakingChanges.length === 0) {
    return null;
  }
  const checked = upgradesUtils.checkedAgo({ checkedAt: report.checkedAt });
  return (
    <Collapsible
      data-testid="upgrades-not-found"
      open={open || holdsOpenItem}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next && holdsOpenItem) {
          onOpenItemChange(null);
        }
      }}
      className={cn(adminSurface.card, 'flex flex-col')}
    >
      <CollapsibleTrigger asChild>
        <button
          {...adminControl(AdminControl.UPGRADES_NOT_FOUND_TOGGLE)}
          type="button"
          className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-left transition-colors hover:bg-gray-2 sm:px-5"
        >
          <ChevronRight
            aria-hidden
            className={cn(
              'size-4 shrink-0 text-gray-11 transition-transform',
              (open || holdsOpenItem) && 'rotate-90',
            )}
          />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold text-gray-12">
              {t('Checked, not found on this instance ({count})', {
                count: breakingChanges.length,
              })}
            </span>
            <span className="text-xs text-gray-11 text-pretty">
              {t(
                'Each check ran and matched nothing here. Open one if you think a check missed something.',
              )}
            </span>
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent
        className={cn('flex flex-col divide-y border-t', adminSurface.divider)}
      >
        {breakingChanges.map((breakingChange) => (
          <BreakingChangeRow
            key={breakingChange.itemId}
            breakingChange={breakingChange}
            reason={t('The check ran {when} and found nothing.', {
              when: checked,
            })}
            checkedClean
            open={openItemId === breakingChange.itemId}
            onOpenChange={(next) =>
              onOpenItemChange(next ? breakingChange.itemId : null)
            }
          />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function NoNewerPanel({ action }: { action: ReactNode }) {
  return (
    <SettingsPanel title={t('Breaking changes')} action={action} flush>
      <p
        data-testid="upgrades-no-breaking-changes"
        className="px-5 py-4 text-sm text-gray-11"
      >
        {t('Nothing to review until a newer release comes out.')}
      </p>
    </SettingsPanel>
  );
}

function reviewReason({
  breakingChange,
}: {
  breakingChange: UpgradeReportItem;
}): string {
  if (breakingChange.status === UpgradeReportItemStatus.ERROR) {
    return t(
      'The check failed to run here, so review this breaking change yourself.',
    );
  }
  switch (breakingChange.reviewReason) {
    case UpgradeReviewReason.UNSUPPORTED:
      if (
        upgradesUtils.cannotCheck({ findings: breakingChange.findings })
          .length > 0
      ) {
        return t(
          'Parts of this instance could not run this check, so review this breaking change yourself.',
        );
      }
      return breakingChange.runnableFrom
        ? t('This check needs {version} or later to run here.', {
            version: breakingChange.runnableFrom,
          })
        : t('This check needs a newer version of the app to run here.');
    case UpgradeReviewReason.CHECK_LIMIT:
      return t(
        'This report reached its limit of checks, so this one did not run.',
      );
    case UpgradeReviewReason.NO_CHECK:
    case undefined:
      return t('This breaking change has no check, so review it yourself.');
  }
}

type BreakingChangesProps = {
  breakingChanges: UpgradeReportItem[];
  openItemId: string | null;
  onOpenItemChange: (itemId: string | null) => void;
};
