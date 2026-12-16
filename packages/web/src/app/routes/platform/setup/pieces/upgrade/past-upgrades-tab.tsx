import {
  PieceUpgradeRunStatus,
  PieceUpgradeRunSummary,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { Calendar, CheckIcon, History, Tag, Workflow } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { AdminDataTable, StatusDot } from '@/app/components/admin';
import {
  CURSOR_QUERY_PARAM,
  LIMIT_QUERY_PARAM,
  RowDataWithActions,
} from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { pieceUpgradeRunQueries } from '@/features/piece-upgrade-runs';
import { formatUtils } from '@/lib/format-utils';
import { pieceUpgradeStatusUtils } from '@/lib/statuses';

import { pieceUpgradeRunUtils } from './piece-upgrade-run-utils';
import { RunCounts } from './run-counts';

export const PastUpgradesTab = ({ pieceName }: PastUpgradesTabProps) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const cursor = searchParams.get(CURSOR_QUERY_PARAM) ?? undefined;
  const limitParam = searchParams.get(LIMIT_QUERY_PARAM);
  const runColumns = useMemo(() => buildRunColumns(), []);
  const { data, isLoading, isError, refetch } = pieceUpgradeRunQueries.useRuns({
    pieceName,
    cursor,
    limit: limitParam ? parseInt(limitParam, 10) : undefined,
  });

  return (
    <AdminDataTable
      emptyStateTextTitle={t('No upgrades yet')}
      emptyStateTextDescription={t(
        'Upgrades of this piece and their reverts show up here.',
      )}
      emptyStateIcon={<History />}
      columns={runColumns}
      page={data}
      isLoading={isLoading}
      isError={isError}
      errorStateEntity={t('upgrades')}
      onRetry={refetch}
      onRowClick={(run) =>
        navigate(pieceUpgradeRunUtils.runPagePath({ pieceName, runId: run.id }))
      }
    />
  );
};

function buildRunColumns(): ColumnDef<
  RowDataWithActions<PieceUpgradeRunSummary>
>[] {
  return [
    {
      accessorKey: 'targetVersion',
      size: 260,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Change')} icon={Tag} />
      ),
      cell: ({ row }) => (
        <span>{pieceUpgradeRunUtils.runTitle(row.original)}</span>
      ),
    },
    {
      accessorKey: 'status',
      size: 160,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Status')}
          icon={CheckIcon}
        />
      ),
      cell: ({ row }) => (
        <StatusDot
          status={pieceUpgradeStatusUtils.runDisplayStatus(row.original)}
          pulse={row.original.status === PieceUpgradeRunStatus.RUNNING}
        >
          {pieceUpgradeStatusUtils.runStatusLabel(
            pieceUpgradeStatusUtils.runDisplayStatus(row.original),
          )}
        </StatusDot>
      ),
    },
    {
      id: 'flows',
      size: 300,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Flows')}
          icon={Workflow}
        />
      ),
      cell: ({ row }) => <RunCounts run={row.original} />,
    },
    {
      accessorKey: 'created',
      size: 200,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Started')}
          icon={Calendar}
        />
      ),
      cell: ({ row }) => (
        <span>{formatUtils.formatDate(new Date(row.original.created))}</span>
      ),
    },
  ];
}

type PastUpgradesTabProps = {
  pieceName: string;
};
