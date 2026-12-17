import {
  isNil,
  UpgradePieceMoveGroup,
  UpgradePieceMoveState,
  UpgradeReportItem,
  UpgradeReportItemStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import { TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { BeforeRowKind, upgradesUtils } from '../lib/upgrades-utils';

import { NoteActions, ReportRow, rowLook, WhatToDo } from './report-row';

export function PieceMigrationsRow({
  item,
  open,
  onOpenChange,
}: {
  item: UpgradeReportItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const passed = item.status === UpgradeReportItemStatus.PASS;
  const failed = item.status === UpgradeReportItemStatus.ERROR;
  const summary = upgradesUtils.pieceMovesSummary({ moves: item.pieceMoves });
  const groups = item.pieceMoves?.groups ?? [];
  return (
    <ReportRow
      testId="upgrades-piece-migrations-row"
      title={
        passed || failed
          ? t('Piece migrations')
          : t(
              'Piece migrations: {count, plural, =1 {# step moves to a newer piece version} other {# steps move to newer piece versions}}',
              { count: summary.steps },
            )
      }
      version={item.release}
      summary={
        passed || failed
          ? t('Steps on this instance')
          : t(
              '{flows, plural, =1 {# flow} other {# flows}}, {pieces, plural, =1 {# piece} other {# pieces}}',
              { flows: summary.flows, pieces: summary.pieces },
            )
      }
      look={rowLook({
        impact: upgradesUtils.beforeRowImpact({
          row: { kind: BeforeRowKind.PIECE_MIGRATIONS, item },
        }),
        noteStatus: item.noteStatus?.status,
        passed,
      })}
      open={open}
      onOpenChange={onOpenChange}
    >
      {failed ? (
        <p className="text-sm text-warning-11">
          {t('This check could not run. Re-check to try again.')}
        </p>
      ) : passed ? (
        <p className="max-w-[72ch] text-sm text-gray-12">
          {t(
            'No step on this instance uses a piece version that this upgrade moves.',
          )}
        </p>
      ) : (
        <>
          <p className="max-w-[72ch] text-sm text-gray-12">
            {t(
              'The upgrade moves these steps to another piece version on its own, the first time each flow is read. Test the flows that matter to you after upgrading.',
            )}
          </p>
          {groups.map((group) => (
            <PieceMoveGroup
              key={`${group.piece} ${group.from} ${group.to}`}
              group={group}
            />
          ))}
          {summary.missingTargets > 0 && (
            <WhatToDo
              steps={t(
                'Run piece sync before upgrading: in Platform Admin, open Pieces and click Sync from Cloud. Then re-check. A version missing from the catalogue stops the moved steps from loading.',
              )}
            />
          )}
        </>
      )}
      {!passed && (
        <NoteActions noteId={item.noteId} noteStatus={item.noteStatus} />
      )}
    </ReportRow>
  );
}

function PieceMoveGroup({ group }: { group: UpgradePieceMoveGroup }) {
  const hidden = group.stepCount - group.steps.length;
  return (
    <section
      data-testid="upgrades-piece-move"
      className="flex flex-col gap-2"
      aria-label={upgradesUtils.pieceName({ group })}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="text-sm font-medium text-gray-12 tabular-nums">
          {t(
            '{piece}: {from} → {to}, {steps, plural, =1 {# step} other {# steps}} in {flows, plural, =1 {# flow} other {# flows}}',
            {
              piece: upgradesUtils.pieceName({ group }),
              from: group.from,
              to: group.to,
              steps: group.stepCount,
              flows: group.flowCount,
            },
          )}
        </h3>
        {!group.targetInCatalogue && (
          <Badge variant="destructive">{t('Not in catalogue')}</Badge>
        )}
      </div>
      {!group.targetInCatalogue && (
        <p
          data-testid="upgrades-piece-move-missing"
          className="flex max-w-[72ch] items-start gap-2 text-sm text-danger-11"
        >
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {t(
              '{version} is not in this instance’s piece catalogue, so these steps fail to load after the upgrade. Run piece sync before upgrading.',
              { version: group.to },
            )}
          </span>
        </p>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <Table className="text-sm">
          <TableHeader>
            <TableRow>
              <TableHead>{t('Flow')}</TableHead>
              <TableHead>{t('Step')}</TableHead>
              <TableHead>{t('Version')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {group.steps.map((step) => (
              <TableRow key={`${step.flowId} ${step.stepName}`}>
                <TableCell className="min-w-32 break-words">
                  {isNil(step.projectId) ? (
                    step.flowName
                  ) : (
                    <Link
                      {...adminControl(AdminControl.UPGRADES_FINDING_FLOW_LINK)}
                      to={upgradesUtils.flowPath({
                        projectId: step.projectId,
                        flowId: step.flowId,
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-4 hover:text-accent-11"
                    >
                      {step.flowName}
                    </Link>
                  )}
                </TableCell>
                <TableCell className="min-w-28 break-words">
                  {step.stepDisplayName}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {stateText({ states: step.states })}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {hidden > 0 && (
        <p className="text-xs text-gray-11">
          {t('Showing {shown} of {count} steps.', {
            shown: group.steps.length,
            count: group.stepCount,
          })}
        </p>
      )}
    </section>
  );
}

function stateText({ states }: { states: UpgradePieceMoveState[] }): string {
  const published = states.includes(UpgradePieceMoveState.PUBLISHED);
  const draft = states.includes(UpgradePieceMoveState.DRAFT);
  if (published && draft) {
    return t('Published and draft');
  }
  return published ? t('Published') : t('Draft');
}
