import {
  BreakingChangeImpact,
  isNil,
  MarkdownVariant,
  UpgradeNoteStatus,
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
  notes,
  openNoteId,
  onOpenNoteChange,
}: ReviewListProps) {
  const hasNewer = report.target !== report.runningTag;
  return (
    <SettingsPanel
      title={t('Needs your review')}
      description={
        hasNewer
          ? t(
              'Breaking changes from {running} to {target} that apply to this instance, most severe first.',
              { running: report.runningTag, target: report.target },
            )
          : undefined
      }
      flush
    >
      {notes.length === 0 ? (
        <p
          data-testid="upgrades-no-notes"
          className="px-5 py-4 text-sm text-gray-11"
        >
          {hasNewer
            ? t('No breaking changes between your version and {target}', {
                target: report.target,
              })
            : t('Nothing to review until a newer release comes out.')}
        </p>
      ) : (
        notes.map((note) => (
          <ReviewRow
            key={note.noteId}
            note={note}
            open={openNoteId === note.noteId}
            onOpenChange={(open) => onOpenNoteChange(open ? note.noteId : null)}
          />
        ))
      )}
    </SettingsPanel>
  );
}

function ReviewRow({
  note,
  open,
  onOpenChange,
}: {
  note: UpgradeReportItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const steps = upgradesUtils.whatYouNeedToDo({ body: note.body ?? '' });
  const { mutate: setStatus, isPending } =
    upgradesMutations.useSetNoteStatus();
  return (
    <Collapsible
      id={upgradesUtils.noteElementId({ noteId: note.noteId })}
      data-testid="upgrades-review-row"
      open={open}
      onOpenChange={onOpenChange}
      className={cn(!isNil(note.noteStatus) && 'bg-gray-2')}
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
              {note.title}
            </span>
          </button>
        </CollapsibleTrigger>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-11">{note.release}</span>
          {note.impact && <ImpactBadge impact={note.impact} />}
          {note.noteStatus ? (
            <>
              <StatusBadge
                status={note.noteStatus.status}
                text={NOTE_STATUS_LABEL[note.noteStatus.status]()}
              />
              <Button
                {...adminControl(AdminControl.UPGRADES_NOTE_REOPEN_RUN)}
                variant="ghost"
                size="sm"
                disabled={isPending}
                onClick={() => setStatus({ noteId: note.noteId, status: null })}
              >
                {t('Reopen')}
              </Button>
            </>
          ) : (
            NOTE_ACTIONS.map(({ status, control, variant }) => (
              <Button
                key={status}
                {...adminControl(control)}
                variant={variant}
                size="sm"
                disabled={isPending}
                onClick={() => setStatus({ noteId: note.noteId, status })}
              >
                {NOTE_STATUS_LABEL[status]()}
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
          {steps.length > 0 && (
            <CopyButton
              {...adminControl(AdminControl.UPGRADES_NOTE_STEPS_COPY)}
              value={steps}
              variant="ghost"
              size="sm"
            />
          )}
        </div>
        <div className="min-w-0 overflow-x-auto">
          {steps.length > 0 ? (
            <ApMarkdown
              markdown={steps}
              variant={MarkdownVariant.BORDERLESS}
            />
          ) : (
            <p className="text-sm text-gray-11">
              {t('This note has no steps.')}
            </p>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ImpactBadge({ impact }: { impact: BreakingChangeImpact }) {
  const { label, variant } = IMPACT_LOOK[impact];
  return <Badge variant={variant}>{label()}</Badge>;
}

const NOTE_STATUS_LABEL: Record<UpgradeNoteStatus, () => string> = {
  [UpgradeNoteStatus.DONE]: () => t('Done'),
  [UpgradeNoteStatus.NOT_APPLICABLE]: () => t('Not applicable'),
};

const NOTE_ACTIONS = [
  {
    status: UpgradeNoteStatus.DONE,
    control: AdminControl.UPGRADES_NOTE_DONE_RUN,
    variant: 'outline',
  },
  {
    status: UpgradeNoteStatus.NOT_APPLICABLE,
    control: AdminControl.UPGRADES_NOTE_NOT_APPLICABLE_RUN,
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
  notes: UpgradeReportItem[];
  openNoteId: string | null;
  onOpenNoteChange: (noteId: string | null) => void;
};
