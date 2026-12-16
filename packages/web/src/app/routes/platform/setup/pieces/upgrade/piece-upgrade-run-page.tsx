import {
  PieceUpgradeFlowOutcome,
  PieceUpgradeFlowResult,
  PieceUpgradeRun,
  PieceUpgradeRunStatus,
  PieceUpgradeRunType,
  isNil,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  ArrowUpCircle,
  CheckIcon,
  Folder,
  Loader2,
  Undo2,
  Workflow,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import {
  AdminDataTable,
  AdminPage,
  AdminPageHeader,
  StatCard,
  StatGrid,
  StatusDot,
  adminSurface,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { RowDataWithActions } from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { DataTableSelectPopover } from '@/components/custom/data-table/data-table-select-popover';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  pieceUpgradeRunMutations,
  pieceUpgradeRunQueries,
} from '@/features/piece-upgrade-runs';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { formatUtils } from '@/lib/format-utils';
import { pieceUpgradeStatusUtils } from '@/lib/statuses';

import { FlowLink } from './flow-link';
import { pieceUpgradeRunUtils } from './piece-upgrade-run-utils';
import { UpgradeReasons } from './upgrade-reasons';

export const PieceUpgradeRunPage = () => {
  const { pieceName = '', runId = '' } = useParams<{
    pieceName: string;
    runId: string;
  }>();
  const navigate = useNavigate();
  const [confirmingRevert, setConfirmingRevert] = useState(false);
  const [selectedProjects, setSelectedProjects] = useState<Set<string>>(
    new Set(),
  );
  const [selectedOutcomes, setSelectedOutcomes] = useState<Set<string>>(
    new Set(),
  );
  const {
    data: run,
    isLoading,
    isError,
    refetch,
  } = pieceUpgradeRunQueries.useRun(runId);
  const { data: original } = pieceUpgradeRunQueries.useRun(
    run?.revertOf ?? null,
  );
  const { mutate: revert, isPending: isReverting } =
    pieceUpgradeRunMutations.useRevertRun({
      onSuccess: (revertRun) => {
        setConfirmingRevert(false);
        navigate(
          pieceUpgradeRunUtils.runPagePath({ pieceName, runId: revertRun.id }),
        );
      },
    });

  const rows = useMemo(
    () =>
      [...(run?.results ?? [])]
        .sort(
          (a, b) =>
            OUTCOME_ORDER.indexOf(a.outcome) - OUTCOME_ORDER.indexOf(b.outcome),
        )
        .filter(
          (result) =>
            (selectedProjects.size === 0 ||
              selectedProjects.has(result.projectId)) &&
            (selectedOutcomes.size === 0 ||
              selectedOutcomes.has(result.outcome)),
        )
        .map((result): ResultRow => ({ ...result, id: result.flowId })),
    [run, selectedProjects, selectedOutcomes],
  );
  const projectOptions = useMemo(
    () =>
      [
        ...new Map(
          (run?.results ?? []).map((result) => [
            result.projectId,
            result.projectName,
          ]),
        ),
      ].map(([value, label]) => ({ value, label })),
    [run],
  );
  const columns = useMemo(
    () => (run ? buildResultColumns({ run, original }) : []),
    [run, original],
  );

  const back = {
    label: t('Past Upgrades'),
    to: pieceUpgradeRunUtils.upgradePagePath({ pieceName, tab: 'history' }),
  };

  if (isError) {
    return (
      <AdminPage fill>
        <AdminPageHeader back={back} title={null} />
        <DataFetchErrorState
          entity={t('upgrade')}
          onRetry={refetch}
          className={adminSurface.card}
        />
      </AdminPage>
    );
  }

  if (isLoading || !run) {
    return (
      <div className="flex items-center justify-center flex-1">
        <Loader2 className="size-6 animate-spin text-gray-11" />
      </div>
    );
  }

  const canRevert =
    run.type === PieceUpgradeRunType.UPGRADE &&
    run.status !== PieceUpgradeRunStatus.RUNNING &&
    isNil(run.revertedBy) &&
    run.upgraded + run.failed > 0;

  return (
    <AdminPage fill>
      <AdminPageHeader
        back={back}
        title={pieceUpgradeRunUtils.runTitle(run)}
        description={t('Started {date}', {
          date: formatUtils.formatDateWithTime(new Date(run.created), true),
        })}
        badge={
          <StatusDot
            status={pieceUpgradeStatusUtils.runDisplayStatus(run)}
            pulse={run.status === PieceUpgradeRunStatus.RUNNING}
          >
            {pieceUpgradeStatusUtils.runStatusLabel(
              pieceUpgradeStatusUtils.runDisplayStatus(run),
            )}
          </StatusDot>
        }
      >
        {run.revertedBy && (
          <Button
            {...adminControl(AdminControl.PIECES_UPGRADE_REVERT_LINK)}
            variant="outline"
            asChild
          >
            <Link
              to={pieceUpgradeRunUtils.runPagePath({
                pieceName,
                runId: run.revertedBy,
              })}
            >
              <Undo2 className="size-4" />
              {t('View the revert')}
            </Link>
          </Button>
        )}
        {canRevert && (
          <Button
            {...adminControl(AdminControl.PIECES_UPGRADE_REVERT_OPEN)}
            variant="outline"
            onClick={() => setConfirmingRevert(true)}
          >
            <Undo2 className="size-4" />
            {t('Revert this upgrade')}
          </Button>
        )}
      </AdminPageHeader>
      <StatGrid columns={3} className="shrink-0">
        <StatCard
          label={
            run.type === PieceUpgradeRunType.REVERT
              ? t('Reverted')
              : t('Upgraded')
          }
          value={run.upgraded}
          tone="success"
        />
        <StatCard label={t('Skipped')} value={run.skipped} />
        <StatCard
          label={t('Failed')}
          value={run.failed}
          tone={run.failed > 0 ? 'danger' : 'default'}
        />
      </StatGrid>
      <AdminDataTable
        emptyStateTextTitle={t('No flows in this upgrade')}
        emptyStateTextDescription={t(
          'No flow used an older version of this piece when the upgrade started.',
        )}
        emptyStateIcon={<Workflow />}
        columns={columns}
        filters={[
          {
            type: 'input',
            title: t('Flow name'),
            accessorKey: 'flowName',
            icon: CheckIcon,
          },
        ]}
        customFilters={[
          <DataTableSelectPopover
            key="project-filter"
            title={t('Project')}
            selectedValues={selectedProjects}
            options={projectOptions}
            handleFilterChange={(values) =>
              setSelectedProjects(new Set(values))
            }
          />,
          <DataTableSelectPopover
            key="result-filter"
            title={t('Result')}
            selectedValues={selectedOutcomes}
            options={OUTCOME_ORDER.map((outcome) => ({
              value: outcome,
              label: pieceUpgradeStatusUtils.flowOutcomeLabel({
                outcome,
                type: run.type,
              }),
            }))}
            handleFilterChange={(values) =>
              setSelectedOutcomes(new Set(values))
            }
          />,
        ]}
        page={{ data: rows, next: null, previous: null }}
        isLoading={false}
        isError={false}
        errorStateEntity={t('flows')}
        clientFiltering={true}
        virtualizeRows={true}
        hidePagination={true}
      />
      <Dialog open={confirmingRevert} onOpenChange={setConfirmingRevert}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{pieceUpgradeRunUtils.revertTitle(run)}</DialogTitle>
            <DialogDescription>
              {t(
                'Each step this upgrade changed goes back to the version it had before, unless it was changed again since. Published flows are republished. An upgrade can be reverted once.',
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmingRevert(false)}
            >
              {t('Cancel')}
            </Button>
            <Button
              {...adminControl(AdminControl.PIECES_UPGRADE_REVERT_RUN)}
              loading={isReverting}
              onClick={() => revert(run.id)}
            >
              {t('Revert')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminPage>
  );
};

function buildResultColumns({
  run,
  original,
}: {
  run: PieceUpgradeRun;
  original: PieceUpgradeRun | undefined;
}): ColumnDef<RowDataWithActions<ResultRow>>[] {
  return [
    {
      accessorKey: 'flowName',
      size: 240,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Flow')}
          icon={Workflow}
        />
      ),
      cell: ({ row }) => (
        <FlowLink
          projectId={row.original.projectId}
          flowId={row.original.flowId}
          flowName={row.original.flowName}
        />
      ),
    },
    {
      accessorKey: 'projectName',
      size: 160,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Project')}
          icon={Folder}
        />
      ),
      cell: ({ row }) => <span>{row.original.projectName}</span>,
    },
    {
      id: 'change',
      size: 200,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Change')}
          icon={ArrowUpCircle}
        />
      ),
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          {pieceUpgradeRunUtils.versionChange({
            from: row.original.steps.map((step) => step.fromVersion),
            to: targetVersions({ run, original, result: row.original }),
          })}
        </span>
      ),
    },
    {
      accessorKey: 'outcome',
      size: 340,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Result')}
          icon={CheckIcon}
        />
      ),
      cell: ({ row }) => (
        <div className="flex flex-col gap-1">
          <StatusDot status={row.original.outcome}>
            {pieceUpgradeStatusUtils.flowOutcomeLabel({
              outcome: row.original.outcome,
              type: run.type,
            })}
          </StatusDot>
          <UpgradeReasons
            reasons={row.original.reasons}
            error={row.original.error}
          />
        </div>
      ),
    },
  ];
}

function targetVersions({
  run,
  original,
  result,
}: {
  run: PieceUpgradeRun;
  original: PieceUpgradeRun | undefined;
  result: PieceUpgradeFlowResult;
}): string[] {
  if (run.type === PieceUpgradeRunType.UPGRADE) {
    return [run.targetVersion];
  }
  const originalSteps =
    original?.results.find(
      (originalResult) => originalResult.flowId === result.flowId,
    )?.steps ?? [];
  return result.steps.map(
    (step) =>
      originalSteps.find(
        (originalStep) => originalStep.stepName === step.stepName,
      )?.fromVersion ?? '…',
  );
}

const OUTCOME_ORDER = [
  PieceUpgradeFlowOutcome.FAILED,
  PieceUpgradeFlowOutcome.SKIPPED,
  PieceUpgradeFlowOutcome.PENDING,
  PieceUpgradeFlowOutcome.UPGRADED,
];

type ResultRow = PieceUpgradeFlowResult & { id: string };
