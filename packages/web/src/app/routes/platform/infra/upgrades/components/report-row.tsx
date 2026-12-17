import {
  BreakingChangeImpact,
  isNil,
  MarkdownVariant,
  UpgradeFinding,
  UpgradeFindingLevel,
  UpgradeNoteStatus,
  UpgradeNoteStatusRecord,
  UpgradeReportItem,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  ChevronRight,
  CircleCheck,
  Database,
  FolderOpen,
  Info,
  LucideIcon,
  Plug,
  Server,
  TriangleAlert,
  Workflow,
} from 'lucide-react';
import { ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';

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
import { HealthCheckStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { upgradesMutations } from '../lib/upgrades-hooks';
import { SubjectSummary, upgradesUtils } from '../lib/upgrades-utils';

export function ReportRow({
  id,
  testId = 'upgrades-report-row',
  title,
  version,
  summary,
  look,
  open,
  onOpenChange,
  children,
}: ReportRowProps) {
  const { icon: Icon, iconClassName } = ROW_ICON[look.tone];
  const mobileMeta = [version, look.label, summary].filter(Boolean).join(' · ');
  return (
    <Collapsible
      id={id}
      data-testid={testId}
      open={open}
      onOpenChange={onOpenChange}
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="grid w-full grid-cols-[1rem_minmax(0,1fr)_1rem] items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-2 sm:grid-cols-[1rem_minmax(0,1fr)_auto_7.5rem_1rem] sm:px-5"
        >
          <Icon aria-hidden className={cn('size-4', iconClassName)} />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-medium break-words text-gray-12">
              {title}
            </span>
            {summary && (
              <span className="hidden text-xs text-gray-11 sm:block">
                {summary}
              </span>
            )}
            {mobileMeta && (
              <span className="text-xs text-gray-11 sm:hidden">
                {mobileMeta}
              </span>
            )}
          </span>
          <span className="hidden text-right text-xs text-gray-11 tabular-nums sm:block">
            {version}
          </span>
          <span className="hidden justify-end sm:flex">{look.pill}</span>
          <ChevronRight
            aria-hidden
            className={cn(
              'size-4 text-gray-11 transition-transform',
              open && 'rotate-90',
            )}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-3 px-4 pb-4 sm:pr-5 sm:pl-12">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function rowLook({
  impact,
  noteStatus,
  passed = false,
  backupSuggested = false,
}: {
  impact: BreakingChangeImpact | undefined;
  noteStatus?: UpgradeNoteStatus;
  passed?: boolean;
  backupSuggested?: boolean;
}): RowLook {
  if (!isNil(noteStatus)) {
    const label = NOTE_STATUS_LABEL[noteStatus]();
    return {
      tone: RowTone.DONE,
      label,
      pill: <StatusBadge status={noteStatus} text={label} />,
    };
  }
  if (passed) {
    const label = t('Passed');
    return {
      tone: RowTone.DONE,
      label,
      pill: <StatusBadge status={HealthCheckStatus.PASSED} text={label} />,
    };
  }
  if (backupSuggested) {
    const label = t('Backup suggested');
    return {
      tone: RowTone.WARNING,
      label,
      pill: <Badge variant="warning">{label}</Badge>,
    };
  }
  if (isNil(impact)) {
    const label = t('Info');
    return {
      tone: RowTone.INFO,
      label,
      pill: <Badge variant="secondary">{label}</Badge>,
    };
  }
  const { label, variant, tone } = IMPACT_LOOK[impact];
  return {
    tone,
    label: label(),
    pill: <Badge variant={variant}>{label()}</Badge>,
  };
}

export function summaryText({
  summary,
}: {
  summary: SubjectSummary;
}): string | undefined {
  const parts = [
    summary.flows > 0
      ? t('{count, plural, =1 {# flow} other {# flows}}', {
          count: summary.flows,
        })
      : null,
    summary.projects > 0
      ? t('{count, plural, =1 {# project} other {# projects}}', {
          count: summary.projects,
        })
      : null,
    summary.connections > 0
      ? t('{count, plural, =1 {# connection} other {# connections}}', {
          count: summary.connections,
        })
      : null,
    envPlace({ summary }),
    ...summary.settings.map(() => t('Postgres setting')),
  ].filter((part): part is string => !isNil(part));
  if (parts.length > 0) {
    return parts.join(', ');
  }
  return summary.findings > 0 ? t('On this instance') : undefined;
}

function envPlace({ summary }: { summary: SubjectSummary }): string | null {
  if (summary.envOnApp && summary.envOnWorkers) {
    return t('On the app and the workers');
  }
  if (summary.envOnApp) {
    return t('On the app');
  }
  return summary.envOnWorkers ? t('On the workers') : null;
}

export function SubjectList({ findings }: { findings: UpgradeFinding[] }) {
  const [showAll, setShowAll] = useState(false);
  const affected = findings.filter(
    (finding) => finding.level === UpgradeFindingLevel.AFFECTED,
  );
  const unchecked = upgradesUtils.cannotCheck({ findings });
  const shown = showAll ? affected : affected.slice(0, SUBJECTS_SHOWN);
  return (
    <>
      {affected.length > 0 && (
        <RowSection
          title={t('Found on this instance')}
          testId="upgrades-subjects"
        >
          <ul className="flex flex-col gap-1.5">
            {shown.map((finding, index) => (
              <li
                key={`${finding.checkId}-${index}`}
                className="flex min-w-0 items-start gap-2 text-sm text-gray-12"
              >
                <SubjectIcon finding={finding} />
                <span className="min-w-0 break-words">
                  <SubjectText finding={finding} />
                </span>
              </li>
            ))}
          </ul>
          {affected.length > shown.length && (
            <div>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setShowAll(true)}
              >
                {t('Show all {count}', { count: affected.length })}
              </Button>
            </div>
          )}
        </RowSection>
      )}
      {unchecked.length > 0 && (
        <RowSection
          title={t('Could not check here')}
          testId="upgrades-unchecked-subjects"
        >
          <ul className="flex flex-col gap-1.5">
            {unchecked.map((finding, index) => (
              <li
                key={`${finding.checkId}-${index}`}
                className="flex min-w-0 items-start gap-2 text-sm text-gray-12"
              >
                <SubjectIcon finding={finding} />
                <span className="min-w-0 break-words">{finding.detail}</span>
              </li>
            ))}
          </ul>
        </RowSection>
      )}
    </>
  );
}

export function RowSection({
  title,
  action,
  testId,
  children,
}: RowSectionProps) {
  return (
    <section className="flex flex-col gap-2" data-testid={testId}>
      <div className="flex h-5 items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-gray-11">{title}</h4>
        {action}
      </div>
      {children}
    </section>
  );
}

function SubjectIcon({ finding }: { finding: UpgradeFinding }) {
  const { subject } = finding;
  const Icon = !isNil(subject.flowId)
    ? Workflow
    : !isNil(subject.projectId)
    ? FolderOpen
    : !isNil(subject.connectionId) || !isNil(subject.pieceName)
    ? Plug
    : !isNil(subject.envVar) || !isNil(subject.workerId)
    ? Server
    : !isNil(subject.setting)
    ? Database
    : Info;
  return <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-gray-11" />;
}

function SubjectText({ finding }: { finding: UpgradeFinding }) {
  const { subject } = finding;
  if (!isNil(subject.flowId) && !isNil(subject.projectId)) {
    return (
      <Link
        {...adminControl(AdminControl.UPGRADES_FINDING_FLOW_LINK)}
        to={upgradesUtils.flowPath({
          projectId: subject.projectId,
          flowId: subject.flowId,
        })}
        target="_blank"
        rel="noreferrer"
        className="underline underline-offset-4 hover:text-accent-11"
      >
        {finding.detail}
      </Link>
    );
  }
  if (!isNil(subject.projectId)) {
    return (
      <Link
        {...adminControl(AdminControl.UPGRADES_FINDING_PROJECT_LINK)}
        to={upgradesUtils.projectPath({ projectId: subject.projectId })}
        target="_blank"
        rel="noreferrer"
        className="underline underline-offset-4 hover:text-accent-11"
      >
        {t('Project {project}', { project: subject.projectId })}
      </Link>
    );
  }
  if (!isNil(subject.flowId)) {
    return <>{t('Flow {flow}', { flow: subject.flowId })}</>;
  }
  if (!isNil(subject.connectionId) && isNil(subject.pieceName)) {
    return (
      <>{t('Connection {connection}', { connection: subject.connectionId })}</>
    );
  }
  return <>{finding.detail}</>;
}

export function WhatToDo({ steps }: { steps: string }) {
  if (steps.length === 0) {
    return null;
  }
  return (
    <RowSection
      title={t('What you need to do')}
      action={
        <CopyButton
          {...adminControl(AdminControl.UPGRADES_NOTE_STEPS_COPY)}
          value={steps}
          variant="ghost"
          size="icon-xs"
        />
      }
    >
      <div className="max-w-[72ch] min-w-0 overflow-x-auto [&_:is(p,ul,ol):first-child]:mt-0 [&_:is(p,ul,ol):last-child]:mb-0">
        <ApMarkdown
          markdown={steps}
          variant={MarkdownVariant.BORDERLESS}
          literal
        />
      </div>
    </RowSection>
  );
}

export function NoteActions({
  noteId,
  noteStatus,
}: {
  noteId: string;
  noteStatus: UpgradeNoteStatusRecord | undefined;
}) {
  const { mutate: setStatus, isPending } = upgradesMutations.useSetNoteStatus();
  if (noteStatus) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-gray-11">
          {NOTE_STATUS_MARKED[noteStatus.status]()}
        </span>
        <Button
          {...adminControl(AdminControl.UPGRADES_NOTE_REOPEN_RUN)}
          variant="ghost"
          size="sm"
          disabled={isPending}
          onClick={() => setStatus({ noteId, status: null })}
        >
          {t('Reopen')}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {NOTE_ACTIONS.map(({ status, control, variant, label }) => (
        <Button
          key={status}
          {...adminControl(control)}
          variant={variant}
          size="sm"
          disabled={isPending}
          onClick={() => setStatus({ noteId, status })}
        >
          {label()}
        </Button>
      ))}
    </div>
  );
}

export function NoteRow({
  note,
  open,
  onOpenChange,
  reason,
  checkedClean = false,
}: NoteRowProps) {
  const summary = summaryText({
    summary: upgradesUtils.subjectSummary({ findings: note.findings }),
  });
  const look = rowLook({
    impact: note.impact,
    noteStatus: note.noteStatus?.status,
  });
  return (
    <ReportRow
      id={upgradesUtils.noteElementId({ noteId: note.noteId })}
      title={note.title}
      version={note.release}
      summary={summary}
      look={checkedClean ? { ...look, tone: RowTone.CLEAR } : look}
      open={open}
      onOpenChange={onOpenChange}
    >
      {reason && <p className="max-w-[72ch] text-sm text-gray-11">{reason}</p>}
      <SubjectList findings={note.findings} />
      <WhatToDo
        steps={upgradesUtils.whatYouNeedToDo({ body: note.body ?? '' })}
      />
      {!checkedClean && (
        <NoteActions noteId={note.noteId} noteStatus={note.noteStatus} />
      )}
    </ReportRow>
  );
}

export enum RowTone {
  DANGER = 'danger',
  WARNING = 'warning',
  INFO = 'info',
  DONE = 'done',
  CLEAR = 'clear',
}

const ROW_ICON: Record<RowTone, { icon: LucideIcon; iconClassName: string }> = {
  [RowTone.DANGER]: { icon: TriangleAlert, iconClassName: 'text-danger-11' },
  [RowTone.WARNING]: {
    icon: TriangleAlert,
    iconClassName: 'text-warning-11',
  },
  [RowTone.INFO]: { icon: Info, iconClassName: 'text-gray-11' },
  [RowTone.DONE]: { icon: CircleCheck, iconClassName: 'text-success-11' },
  [RowTone.CLEAR]: { icon: CircleCheck, iconClassName: 'text-gray-11' },
};

const NOTE_STATUS_LABEL: Record<UpgradeNoteStatus, () => string> = {
  [UpgradeNoteStatus.DONE]: () => t('Done'),
  [UpgradeNoteStatus.NOT_APPLICABLE]: () => t('Not applicable'),
};

const NOTE_STATUS_MARKED: Record<UpgradeNoteStatus, () => string> = {
  [UpgradeNoteStatus.DONE]: () => t('Marked as done.'),
  [UpgradeNoteStatus.NOT_APPLICABLE]: () => t('Marked as not applicable.'),
};

const NOTE_ACTIONS = [
  {
    status: UpgradeNoteStatus.DONE,
    control: AdminControl.UPGRADES_NOTE_DONE_RUN,
    variant: 'outline',
    label: () => t('Mark as done'),
  },
  {
    status: UpgradeNoteStatus.NOT_APPLICABLE,
    control: AdminControl.UPGRADES_NOTE_NOT_APPLICABLE_RUN,
    variant: 'ghost',
    label: () => t('Not applicable'),
  },
] as const;

const IMPACT_LOOK: Record<
  BreakingChangeImpact,
  {
    label: () => string;
    variant: 'destructive' | 'warning' | 'secondary';
    tone: RowTone;
  }
> = {
  [BreakingChangeImpact.BLOCKS_UPGRADE]: {
    label: () => t('Blocks upgrade'),
    variant: 'destructive',
    tone: RowTone.DANGER,
  },
  [BreakingChangeImpact.FLOWS_FAIL]: {
    label: () => t('Flows fail'),
    variant: 'destructive',
    tone: RowTone.DANGER,
  },
  [BreakingChangeImpact.FLOWS_MAY_FAIL]: {
    label: () => t('Flows may fail'),
    variant: 'warning',
    tone: RowTone.WARNING,
  },
  [BreakingChangeImpact.BEHAVIOR_CHANGES]: {
    label: () => t('Behavior changes'),
    variant: 'secondary',
    tone: RowTone.INFO,
  },
  [BreakingChangeImpact.FEATURE_REMOVED]: {
    label: () => t('Feature removed'),
    variant: 'secondary',
    tone: RowTone.INFO,
  },
};

const SUBJECTS_SHOWN = 10;

type RowLook = {
  tone: RowTone;
  label: string;
  pill: ReactNode;
};

type ReportRowProps = {
  id?: string;
  testId?: string;
  title: string;
  version?: string;
  summary?: string;
  look: RowLook;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
};

type RowSectionProps = {
  title: string;
  action?: ReactNode;
  testId?: string;
  children: ReactNode;
};

type NoteRowProps = {
  note: UpgradeReportItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reason?: string;
  checkedClean?: boolean;
};
