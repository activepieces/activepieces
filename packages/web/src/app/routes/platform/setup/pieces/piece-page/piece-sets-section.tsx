import { PieceMetadataModel } from '@activepieces/pieces-framework';
import {
  isNil,
  PieceSelectionMode,
  PieceSet,
  PieceUsageFlow,
  ProjectWithLimits,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { AdminSection, SettingsPanel } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Badge } from '@/components/ui/badge';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { LockedFeatureRow } from '@/features/billing';
import { pieceSetMutations, pieceUsageQueries } from '@/features/piece-sets';
import { getProjectName, projectHooks } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';

import { piecesV5Queries, piecesV5Utils } from '../pieces-v5-api';

import { PiecePageAddRow, PiecePageRow } from './piece-page-rows';

export function PieceSetsSection({ piece }: { piece: PieceMetadataModel }) {
  const { platform } = platformHooks.useCurrentPlatform();
  const isEnabled = platform.plan.managePiecesEnabled;
  const navigate = useNavigate();
  const {
    data: sets,
    isLoading,
    isError,
    refetch,
  } = piecesV5Queries.useAllPieceSets();
  const { data: platformsData } = projectHooks.useProjectsForPlatforms();
  const { data: usage } = pieceUsageQueries.usePieceUsage(
    piece.name,
    isEnabled,
  );
  const projects = useMemo(
    () => platformsData?.flatMap((p) => p.projects) ?? [],
    [platformsData],
  );

  const included = useMemo(
    () =>
      sets
        ? piecesV5Utils.setsIncludingPiece({ sets, pieceName: piece.name })
        : [],
    [sets, piece.name],
  );
  const notIncluded = useMemo(
    () => (sets ?? []).filter((set) => !included.includes(set)),
    [sets, included],
  );

  const hasSingleSet =
    isEnabled && !isLoading && !isError && sets?.length === 1;
  if (hasSingleSet) {
    return null;
  }

  return (
    <AdminSection title={t('Available to')}>
      {!isEnabled ? (
        <LockedFeatureRow
          unlocked={isEnabled}
          featureKey="PIECES"
          line={t('Choosing which projects see a piece is locked.')}
        />
      ) : isError ? (
        <DataFetchErrorState entity={t('piece sets')} onRetry={refetch} />
      ) : (
        <SettingsPanel flush>
          {isLoading && (
            <div className="flex flex-col gap-2 px-5 py-4">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-32" />
            </div>
          )}
          {!isLoading && included.length === 0 && (
            <PiecePageRow
              title={t('Not in any set')}
              meta={t('No project can use {piece} yet.', {
                piece: piece.displayName,
              })}
            />
          )}
          {included.map((set) => (
            <PiecePageRow
              key={set.id}
              title={
                <>
                  <span className="truncate">{set.name}</span>
                  {set.isDefault && set.name !== 'Default' && (
                    <Badge variant="secondary">{t('Default')}</Badge>
                  )}
                </>
              }
              meta={setMeta({ set, projects, flows: usage?.flows })}
              onClick={() => navigate(`/platform/pieces/piece-sets/${set.id}`)}
            >
              <RequiredBadge set={set} pieceName={piece.name} />
              <span>{actionsSummary({ set, piece })}</span>
            </PiecePageRow>
          ))}
          <AddToSetPopover
            piece={piece}
            sets={notIncluded}
            projects={projects}
            disabled={isLoading}
          />
        </SettingsPanel>
      )}
    </AdminSection>
  );
}

function AddToSetPopover({
  piece,
  sets,
  projects,
  disabled,
}: {
  piece: PieceMetadataModel;
  sets: PieceSet[];
  projects: ProjectWithLimits[];
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { mutate: updateSet } = pieceSetMutations.useUpdatePieceSet();

  const addToSet = (set: PieceSet) => {
    setOpen(false);
    updateSet({
      id: set.id,
      request: {
        pieces: {
          mode: set.config.pieces.mode,
          exceptions:
            set.config.pieces.mode === PieceSelectionMode.INCLUDE_ALL
              ? set.config.pieces.exceptions.filter(
                  (name) => name !== piece.name,
                )
              : [...set.config.pieces.exceptions, piece.name],
        },
        actions: { [piece.name]: { mode: 'all' } },
        triggers: { [piece.name]: { mode: 'all' } },
      },
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <PiecePageAddRow label={t('Add to a set')} disabled={disabled} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <Command>
          <CommandInput placeholder={t('Search sets')} />
          <CommandList>
            <CommandEmpty>
              {sets.length === 0
                ? t('{piece} is in every set.', { piece: piece.displayName })
                : t('No sets found')}
            </CommandEmpty>
            {sets.length > 0 && (
              <CommandGroup
                heading={t('Sets without {piece}', {
                  piece: piece.displayName,
                })}
              >
                {sets.map((set) => (
                  <CommandItem
                    key={set.id}
                    value={set.name}
                    onSelect={() => addToSet(set)}
                    className="flex-col items-start gap-0.5"
                  >
                    <span>{set.name}</span>
                    <span className="text-xs text-gray-11">
                      {projectsSummary({ set, projects })}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
          {sets.length > 0 && (
            <div className="border-t px-3 py-2 text-xs text-gray-11">
              {t('Added with all actions. Limit actions on the set page.')}
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function RequiredBadge({
  set,
  pieceName,
}: {
  set: PieceSet;
  pieceName: string;
}) {
  const count = set.config.requiredActions.actions[pieceName]?.length ?? 0;
  if (count === 0) {
    return null;
  }
  return <Badge variant="info">{t('Required action')}</Badge>;
}

function actionsSummary({
  set,
  piece,
}: {
  set: PieceSet;
  piece: PieceMetadataModel;
}): string {
  const selectedActions = set.config.selectedActions[piece.name];
  const selectedTriggers = set.config.selectedTriggers[piece.name];
  const actionNames = Object.values(piece.actions)
    .filter((action) => action.audience !== 'ai')
    .map((action) => action.name);
  const triggerNames = Object.keys(piece.triggers);
  const total = actionNames.length + triggerNames.length;
  const selected =
    (isNil(selectedActions)
      ? actionNames.length
      : actionNames.filter((name) => selectedActions.includes(name)).length) +
    (isNil(selectedTriggers)
      ? triggerNames.length
      : triggerNames.filter((name) => selectedTriggers.includes(name)).length);
  if (selected === total) {
    return t('All actions');
  }
  return t('{selected} of {total} actions & triggers', { selected, total });
}

function setMeta({
  set,
  projects,
  flows,
}: {
  set: PieceSet;
  projects: ProjectWithLimits[];
  flows: PieceUsageFlow[] | undefined;
}): string {
  const setProjects = projectsInSet({ set, projects });
  if (setProjects.length === 0) {
    return t('No projects yet');
  }
  const projectsPart = set.isDefault
    ? t('{count, plural, one {# other project} other {# other projects}}', {
        count: setProjects.length,
      })
    : projectsSummary({ set, projects });
  if (flows === undefined) {
    return projectsPart;
  }
  const projectIds = new Set(setProjects.map((project) => project.id));
  const flowCount = flows.filter((flow) =>
    projectIds.has(flow.projectId),
  ).length;
  return `${projectsPart} · ${t(
    '{count, plural, one {# flow} other {# flows}}',
    { count: flowCount },
  )}`;
}

function projectsInSet({
  set,
  projects,
}: {
  set: PieceSet;
  projects: ProjectWithLimits[];
}): ProjectWithLimits[] {
  return projects.filter((project) =>
    set.isDefault
      ? project.pieceSetId === set.id || isNil(project.pieceSetId)
      : project.pieceSetId === set.id,
  );
}

function projectsSummary({
  set,
  projects,
}: {
  set: PieceSet;
  projects: ProjectWithLimits[];
}): string {
  const names = projectsInSet({ set, projects }).map((project) =>
    getProjectName(project),
  );
  if (names.length === 0) {
    return t('No projects yet');
  }
  const shown = names.slice(0, 3).join(', ');
  const rest = names.length - 3;
  return rest > 0
    ? t('{names} +{count}', { names: shown, count: rest })
    : shown;
}
