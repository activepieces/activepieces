import {
  PieceSelectionMode,
  PieceSet,
  ProjectWithLimits,
  RequiredActionsMode,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { ChevronRight, Layers } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDebouncedCallback } from 'use-debounce';

import {
  AdminDataTable,
  AdminPage,
  AdminPageHeader,
  adminPageResources,
} from '@/app/components/admin';
import {
  CURSOR_QUERY_PARAM,
  RowDataWithActions,
} from '@/components/custom/data-table';
import { SearchInput } from '@/components/custom/search-input';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { pieceSetQueries, pieceSetUtils } from '@/features/piece-sets';
import { platformHooks } from '@/hooks/platform-hooks';

import { CreatePieceSetDialog } from './create-piece-set-dialog';

const SEARCH_DEBOUNCE_MS = 300;

export const PieceSetsTab = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const isSample = !platform.plan.managePiecesEnabled;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const cursor = searchParams.get(CURSOR_QUERY_PARAM) ?? undefined;
  const limitParam = searchParams.get('limit');
  const limit = limitParam ? parseInt(limitParam, 10) : undefined;
  const name = searchParams.get('name') ?? undefined;

  const {
    data: pieceSetsPage,
    isLoading,
    isLoadingError: isError,
    refetch,
  } = pieceSetQueries.usePieceSets({ cursor, limit, name });
  const { data: defaultSet } = pieceSetQueries.useDefaultPieceSet();
  const {
    projects,
    isLoading: isProjectsLoading,
    isLoadingError: projectsFailedToLoad,
  } = pieceSetQueries.usePlatformProjects();

  const pieceSets = useMemo<PieceSet[]>(
    () => (isSample ? SAMPLE_PIECE_SETS : pieceSetsPage?.data ?? []),
    [isSample, pieceSetsPage],
  );
  const defaultSetName = isSample
    ? SAMPLE_PIECE_SETS[0].name
    : defaultSet?.name;

  const columns: ColumnDef<RowDataWithActions<PieceSet>>[] = useMemo(
    () => [
      {
        accessorKey: 'name',
        header: t('Set'),
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2">
            <TextWithTooltip tooltipMessage={row.original.name}>
              <span className="truncate font-medium">{row.original.name}</span>
            </TextWithTooltip>
            {pieceSetUtils.showsDefaultBadge(row.original) && (
              <Badge variant="secondary">{t('Default')}</Badge>
            )}
          </div>
        ),
      },
      {
        id: 'pieces',
        header: t('Pieces'),
        cell: ({ row }) => (
          <span>{pieceSetUtils.piecesSummary(row.original)}</span>
        ),
      },
      {
        id: 'requiredActions',
        header: t('Required actions'),
        cell: ({ row }) => {
          const summary = pieceSetUtils.requiredActionsSummary(row.original);
          return summary ? (
            <span>{summary}</span>
          ) : (
            <span className="text-gray-11">{t('None')}</span>
          );
        },
      },
      {
        id: 'projects',
        header: t('Projects'),
        cell: ({ row }) => (
          <ProjectsCell
            pieceSet={row.original}
            projects={projects}
            isSample={isSample}
            isLoading={isProjectsLoading}
            failedToLoad={projectsFailedToLoad}
          />
        ),
      },
      {
        id: 'chevron',
        size: 40,
        cell: () => (
          <div className="flex justify-end">
            <ChevronRight className="size-4 text-gray-11" />
          </div>
        ),
      },
    ],
    [projects, isSample, isProjectsLoading, projectsFailedToLoad],
  );

  return (
    <AdminPage width="wide">
      <AdminPageHeader
        title={t('Piece sets')}
        description={t(
          'Each project uses one set. A set picks the pieces and required actions.',
        )}
        resources={adminPageResources.pieceSets}
      >
        <CreatePieceSetDialog />
      </AdminPageHeader>
      <div className="flex min-h-0 flex-col gap-4">
        <AdminDataTable
          emptyStateTextTitle={t('No piece sets found')}
          emptyStateTextDescription={t(
            'Create a piece set to control which pieces are available to specific projects',
          )}
          emptyStateIcon={<Layers />}
          columns={columns}
          customFilters={[
            <PieceSetsSearch
              key="search"
              value={name ?? ''}
              onChange={(value) =>
                setSearchParams(
                  (prev) => {
                    const next = new URLSearchParams(prev);
                    next.delete(CURSOR_QUERY_PARAM);
                    if (value) {
                      next.set('name', value);
                    } else {
                      next.delete('name');
                    }
                    return next;
                  },
                  { replace: true },
                )
              }
            />,
          ]}
          page={{
            data: pieceSets,
            next: isSample ? null : pieceSetsPage?.next ?? null,
            previous: isSample ? null : pieceSetsPage?.previous ?? null,
          }}
          isLoading={isLoading && !isSample}
          isError={isError && !isSample}
          errorStateEntity={t('piece sets')}
          onRetry={refetch}
          onRowClick={(pieceSet) =>
            navigate(`/platform/pieces/piece-sets/${pieceSet.id}`)
          }
        />
        {defaultSetName && (
          <p className="text-sm text-gray-11">
            {t('New projects start in {name}.', { name: defaultSetName })}
          </p>
        )}
      </div>
    </AdminPage>
  );
};

const PieceSetsSearch = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) => {
  const [query, setQuery] = useState(value);
  const debouncedChange = useDebouncedCallback(onChange, SEARCH_DEBOUNCE_MS);
  return (
    <div className="w-full max-w-xs">
      <SearchInput
        placeholder={t('Search sets')}
        value={query}
        onChange={(next) => {
          setQuery(next);
          debouncedChange(next);
        }}
      />
    </div>
  );
};

const ProjectsCell = ({
  pieceSet,
  projects,
  isSample,
  isLoading,
  failedToLoad,
}: {
  pieceSet: PieceSet;
  projects: ProjectWithLimits[];
  isSample: boolean;
  isLoading: boolean;
  failedToLoad: boolean;
}) => {
  if (isLoading) {
    return <Skeleton className="h-4 w-24" />;
  }
  if (failedToLoad) {
    return <span className="text-gray-10">—</span>;
  }
  const names = isSample
    ? SAMPLE_PROJECT_NAMES[pieceSet.id] ?? []
    : projects
        .filter((project) =>
          pieceSetUtils.isProjectInSet({ pieceSet, project }),
        )
        .map((project) => project.displayName);

  if (pieceSet.isDefault) {
    return (
      <span className="text-gray-11">
        {t('All other projects ({count})', { count: names.length })}
      </span>
    );
  }
  if (names.length === 0) {
    return <span className="text-gray-10">{t('No projects yet')}</span>;
  }
  return (
    <TextWithTooltip tooltipMessage={names.join(', ')}>
      <span className="block truncate text-gray-11">
        {pieceSetUtils.summarizeProjectNames(names)}
      </span>
    </TextWithTooltip>
  );
};

function samplePieceSet({
  id,
  name,
  isDefault = false,
  mode,
  exceptionCount,
  requiredActions,
  requiredMode = RequiredActionsMode.ALL,
}: {
  id: string;
  name: string;
  isDefault?: boolean;
  mode: PieceSelectionMode;
  exceptionCount: number;
  requiredActions: string[];
  requiredMode?: RequiredActionsMode;
}): PieceSet {
  const at = new Date().toISOString();
  return {
    id,
    created: at,
    updated: at,
    platformId: 'sample-platform',
    name,
    key: null,
    isDefault,
    generatedForProjectId: null,
    config: {
      pieces: {
        mode,
        exceptions: Array.from(
          { length: exceptionCount },
          (_, index) => `sample-piece-${index}`,
        ),
      },
      selectedActions: {},
      selectedTriggers: {},
      requiredActions: {
        mode: requiredMode,
        actions:
          requiredActions.length > 0
            ? { '@activepieces/piece-slack': requiredActions }
            : {},
      },
    },
  };
}

const SAMPLE_PIECE_SETS: PieceSet[] = [
  samplePieceSet({
    id: 'sample-default',
    name: 'Default',
    isDefault: true,
    mode: PieceSelectionMode.INCLUDE_ALL,
    exceptionCount: 0,
    requiredActions: [],
  }),
  samplePieceSet({
    id: 'sample-finance',
    name: 'Finance approved',
    mode: PieceSelectionMode.EXCLUDE_ALL,
    exceptionCount: 12,
    requiredActions: ['send_message_to_channel'],
  }),
  samplePieceSet({
    id: 'sample-marketing',
    name: 'Marketing tools',
    mode: PieceSelectionMode.INCLUDE_ALL,
    exceptionCount: 3,
    requiredActions: [],
  }),
  samplePieceSet({
    id: 'sample-sales',
    name: 'Sales stack',
    mode: PieceSelectionMode.INCLUDE_ALL,
    exceptionCount: 1,
    requiredActions: ['send_message_to_channel', 'send_direct_message'],
    requiredMode: RequiredActionsMode.ANY,
  }),
  samplePieceSet({
    id: 'sample-support',
    name: 'Support desk',
    mode: PieceSelectionMode.EXCLUDE_ALL,
    exceptionCount: 9,
    requiredActions: [],
  }),
];

const SAMPLE_PROJECT_NAMES: Record<string, string[]> = {
  'sample-default': Array.from(
    { length: 14 },
    (_, index) => `Project ${index + 1}`,
  ),
  'sample-finance': ['Billing ops', 'Payroll'],
  'sample-marketing': ['Growth', 'Brand site', 'Events', 'Campaigns', 'SEO'],
  'sample-sales': ['Sales EMEA', 'Sales US', 'Sales APAC'],
  'sample-support': [],
};
