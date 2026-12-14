import { isNil } from '@activepieces/core-utils';
import {
  PieceSet,
  PlatformResponse,
  ProjectWithLimits,
  ProjectType,
  WorkerGroupsOverview,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  Lock,
  User,
  Tag,
  Users,
  Workflow,
  Clock,
  Hash,
  Puzzle,
  Server,
} from 'lucide-react';

import { RowDataWithActions } from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { FormattedDate } from '@/components/custom/formatted-date';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { pieceSetQueries } from '@/features/piece-sets';
import { cn } from '@/lib/utils';

import { groupUtils } from '../infra/workers/worker-groups/hooks';

export const projectsTableColumns = ({
  platform,
  pieceSets,
  workerGroupsOverview,
  showWorkerGroups,
}: ProjectsTableColumnsProps): ColumnDef<
  RowDataWithActions<ProjectWithLimits>
>[] => {
  const columns: ColumnDef<RowDataWithActions<ProjectWithLimits>>[] = [
    {
      accessorKey: 'displayName',
      size: 220,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Name')} icon={Tag} />
      ),
      cell: ({ row }) => {
        const locked = row.original.plan.locked;
        const isPersonal = row.original.type === ProjectType.PERSONAL;
        const isDefault =
          platform.plan.projectRolesEnabled &&
          platform.defaultProjectIds.includes(row.original.id);

        return (
          <div className="text-left flex min-w-0 items-center justify-start">
            {locked && <Lock className="size-3 mr-1.5" strokeWidth={2.5} />}
            {isPersonal && <User className="size-4 mr-1.5"></User>}
            <span className="flex min-w-0 items-baseline gap-1.5">
              <TextWithTooltip tooltipMessage={row.original.displayName}>
                <span className="min-w-0 font-medium">
                  {row.original.displayName}
                </span>
              </TextWithTooltip>
              {isDefault && <DefaultProjectBadge />}
            </span>
          </div>
        );
      },
    },
    {
      accessorKey: 'type',
      enableHiding: true,
    },
    {
      accessorKey: 'users',
      size: 110,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Active Users')}
          icon={Users}
          className="w-full"
        />
      ),
      cell: ({ row }) => {
        return (
          <div className="text-left tabular-nums">
            <span className="font-medium">
              {row.original.analytics.activeUsers}
            </span>
            <span className="text-gray-11">
              {` / ${row.original.analytics.totalUsers}`}
            </span>
          </div>
        );
      },
    },
    {
      accessorKey: 'flows',
      size: 110,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Active Flows')}
          icon={Workflow}
          className="w-full"
        />
      ),
      cell: ({ row }) => {
        return (
          <div className="text-left tabular-nums">
            <span className="font-medium">
              {row.original.analytics.activeFlows}
            </span>
            <span className="text-gray-11">
              {` / ${row.original.analytics.totalFlows}`}
            </span>
          </div>
        );
      },
    },
  ];

  if (platform.plan.managePiecesEnabled) {
    const defaultPieceSet = pieceSets?.find((pieceSet) => pieceSet.isDefault);
    columns.push({
      accessorKey: 'pieceSetId',
      size: 160,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Piece set')}
          icon={Puzzle}
        />
      ),
      cell: ({ row }) => {
        if (isNil(pieceSets)) {
          return <Skeleton className="h-4 w-24" />;
        }
        const pieceSetId = row.original.pieceSetId;
        const pieceSet = isNil(pieceSetId)
          ? defaultPieceSet
          : pieceSets.find(({ id }) => id === pieceSetId);
        if (isNil(pieceSet) && !isNil(pieceSetId)) {
          return <PieceSetName pieceSetId={pieceSetId} />;
        }
        return (
          <MutedWhenDefault
            text={pieceSet?.name ?? t('All pieces')}
            isDefault={pieceSet?.isDefault ?? true}
          />
        );
      },
    });
  }
  if (showWorkerGroups) {
    columns.push({
      accessorKey: 'workerGroupId',
      size: 150,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Worker group')}
          icon={Server}
        />
      ),
      cell: ({ row }) => {
        const label = row.original.workerGroupId;
        if (!isNil(label) && isNil(workerGroupsOverview)) {
          return <Skeleton className="h-4 w-20" />;
        }
        const known =
          isNil(label) ||
          workerGroupsOverview?.groups.some((group) => group.label === label);
        return (
          <MutedWhenDefault
            text={known ? groupUtils.name(label ?? null) : '-'}
            isDefault={isNil(label)}
          />
        );
      },
    });
  }
  if (platform.plan.embeddingEnabled) {
    columns.push({
      accessorKey: 'externalId',
      size: 130,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('External ID')}
          icon={Hash}
        />
      ),
      cell: ({ row }) => {
        const displayValue =
          isNil(row.original.externalId) ||
          row.original.externalId?.length === 0
            ? '-'
            : row.original.externalId;
        return (
          <TextWithTooltip tooltipMessage={displayValue}>
            <div className="text-left">{displayValue}</div>
          </TextWithTooltip>
        );
      },
    });
  }
  columns.push({
    accessorKey: 'createdAt',
    size: 110,
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title={t('Created')}
        icon={Clock}
      />
    ),
    cell: ({ row }) => {
      return (
        <div className="text-left whitespace-nowrap">
          <FormattedDate date={new Date(row.original.created)} />
        </div>
      );
    },
  });

  return columns;
};

function PieceSetName({ pieceSetId }: { pieceSetId: string }) {
  const { data: pieceSet, isLoading } = pieceSetQueries.usePieceSet(pieceSetId);
  if (isLoading) {
    return <Skeleton className="h-4 w-24" />;
  }
  return <MutedWhenDefault text={pieceSet?.name ?? '-'} isDefault={false} />;
}

function MutedWhenDefault({
  text,
  isDefault,
}: {
  text: string;
  isDefault: boolean;
}) {
  return (
    <TextWithTooltip tooltipMessage={text}>
      <div className={cn('text-left', isDefault && 'text-gray-11')}>{text}</div>
    </TextWithTooltip>
  );
}

function DefaultProjectBadge() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="secondary">{t('Default')}</Badge>
      </TooltipTrigger>
      <TooltipContent side="top">
        {t('All new members join this project as Editors.')}
      </TooltipContent>
    </Tooltip>
  );
}

type ProjectsTableColumnsProps = {
  platform: PlatformResponse;
  pieceSets: PieceSet[] | undefined;
  workerGroupsOverview: WorkerGroupsOverview | undefined;
  showWorkerGroups: boolean;
};
