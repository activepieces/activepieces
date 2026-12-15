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

import { NoteRow } from './report-row';

export function NeedsReviewCard({
  notes,
  openNoteId,
  onOpenNoteChange,
}: NotesProps) {
  if (notes.length === 0) {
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
        {notes.map((note) => (
          <NoteRow
            key={note.noteId}
            note={note}
            reason={reviewReason({ note })}
            open={openNoteId === note.noteId}
            onOpenChange={(open) => onOpenNoteChange(open ? note.noteId : null)}
          />
        ))}
      </div>
    </section>
  );
}

export function NotFoundSection({
  report,
  notes,
  openNoteId,
  onOpenNoteChange,
}: NotesProps & { report: UpgradeReport }) {
  const [open, setOpen] = useState(false);
  const holdsOpenNote = notes.some((note) => note.noteId === openNoteId);
  if (notes.length === 0) {
    return null;
  }
  const checked = upgradesUtils.checkedAgo({ checkedAt: report.checkedAt });
  return (
    <Collapsible
      data-testid="upgrades-not-found"
      open={open || holdsOpenNote}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next && holdsOpenNote) {
          onOpenNoteChange(null);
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
              (open || holdsOpenNote) && 'rotate-90',
            )}
          />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold text-gray-12">
              {t('Checked, not found on this instance ({count})', {
                count: notes.length,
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
        {notes.map((note) => (
          <NoteRow
            key={note.noteId}
            note={note}
            reason={t('The check ran {when} and found nothing.', {
              when: checked,
            })}
            checkedClean
            open={openNoteId === note.noteId}
            onOpenChange={(next) => onOpenNoteChange(next ? note.noteId : null)}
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
        data-testid="upgrades-no-notes"
        className="px-5 py-4 text-sm text-gray-11"
      >
        {t('Nothing to review until a newer release comes out.')}
      </p>
    </SettingsPanel>
  );
}

function reviewReason({ note }: { note: UpgradeReportItem }): string {
  if (note.status === UpgradeReportItemStatus.ERROR) {
    return t('The check failed to run here, so review this note yourself.');
  }
  switch (note.reviewReason) {
    case UpgradeReviewReason.UNSUPPORTED:
      if (upgradesUtils.cannotCheck({ findings: note.findings }).length > 0) {
        return t(
          'Parts of this instance could not run this check, so review this note yourself.',
        );
      }
      return note.runnableFrom
        ? t('This check needs {version} or later to run here.', {
            version: note.runnableFrom,
          })
        : t('This check needs a newer version of the app to run here.');
    case UpgradeReviewReason.CHECK_LIMIT:
      return t(
        'This report reached its limit of checks, so this one did not run.',
      );
    case UpgradeReviewReason.NO_CHECK:
    case undefined:
      return t('This note has no check, so review it yourself.');
  }
}

type NotesProps = {
  notes: UpgradeReportItem[];
  openNoteId: string | null;
  onOpenNoteChange: (noteId: string | null) => void;
};
