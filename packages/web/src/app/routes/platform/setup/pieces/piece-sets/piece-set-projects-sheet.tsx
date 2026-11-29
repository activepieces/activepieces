import { SeekPage } from '@activepieces/core-utils';
import {
  isNil,
  PieceSet,
  ProjectWithLimits,
  tryCatch,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { adminLayout } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { SearchInput } from '@/components/custom/search-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import {
  pieceSetKeys,
  pieceSetMutations,
  pieceSetsApi,
} from '@/features/piece-sets';
import { projectHooks } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { cn } from '@/lib/utils';

export const PieceSetProjectsSheet = ({
  pieceSet,
  open,
  onOpenChange,
}: PieceSetProjectsSheetProps) => {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        data-testid="piece-set-projects-sheet"
        className={cn(adminLayout.sheet.md, 'flex flex-col gap-0 p-0')}
      >
        <SheetHeader className="shrink-0 gap-1 px-6 pt-6 pb-4 pr-12">
          <SheetTitle className="text-lg">{t('Projects')}</SheetTitle>
          <SheetDescription>
            {t('Which projects use {name}', { name: pieceSet.name })}
          </SheetDescription>
        </SheetHeader>
        {open && (
          <ProjectsSheetBody pieceSet={pieceSet} onOpenChange={onOpenChange} />
        )}
      </SheetContent>
    </Sheet>
  );
};
PieceSetProjectsSheet.displayName = 'PieceSetProjectsSheet';

export function usePieceSetAssignedProjects(pieceSet: PieceSet): {
  projects: ProjectWithLimits[];
  isLoading: boolean;
} {
  const { projects: allProjects, isLoading } = usePlatformProjects();
  const projects = useMemo(
    () =>
      allProjects.filter((project) => isAssignedToSet({ pieceSet, project })),
    [allProjects, pieceSet],
  );
  return { projects, isLoading };
}

function ProjectsSheetBody({
  pieceSet,
  onOpenChange,
}: {
  pieceSet: PieceSet;
  onOpenChange: (open: boolean) => void;
}) {
  const {
    projects: allProjects,
    isLoading,
    isError,
    refetch,
  } = usePlatformProjects();
  const { data: allPieceSets, isLoading: setsLoading } = useAllPieceSets();

  const serverAssignedIds = useMemo(
    () =>
      allProjects
        .filter((project) => isAssignedToSet({ pieceSet, project }))
        .map((project) => project.id),
    [allProjects, pieceSet],
  );

  if (isError) {
    return (
      <div className="flex flex-1 items-center justify-center px-6">
        <DataFetchErrorState entity={t('projects')} onRetry={refetch} />
      </div>
    );
  }

  if (isLoading || setsLoading) {
    return (
      <div className="flex flex-1 flex-col gap-3 px-6">
        <Skeleton className="h-9 w-full" />
        <div className="flex flex-col gap-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-11 w-full" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <AssignProjectsForm
      pieceSet={pieceSet}
      allProjects={allProjects}
      allPieceSets={allPieceSets ?? []}
      serverAssignedIds={serverAssignedIds}
      onOpenChange={onOpenChange}
    />
  );
}

function AssignProjectsForm({
  pieceSet,
  allProjects,
  allPieceSets,
  serverAssignedIds,
  onOpenChange,
}: {
  pieceSet: PieceSet;
  allProjects: ProjectWithLimits[];
  allPieceSets: PieceSet[];
  serverAssignedIds: string[];
  onOpenChange: (open: boolean) => void;
}) {
  const [selected, setSelected] = useState<string[]>(serverAssignedIds);
  const [search, setSearch] = useState('');
  const assignMutation = pieceSetMutations.useAssignProjects();
  const removeMutation = pieceSetMutations.useBulkRemoveProjects();
  const isSaving = assignMutation.isPending || removeMutation.isPending;

  const defaultSetName =
    allPieceSets.find((set) => set.isDefault)?.name ?? t('the default set');
  const removedCount = pieceSet.isDefault
    ? 0
    : serverAssignedIds.filter((id) => !selected.includes(id)).length;

  const visibleProjects = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (query === '') return allProjects;
    return allProjects.filter((project) =>
      project.displayName.toLowerCase().includes(query),
    );
  }, [allProjects, search]);

  const toggleProject = (projectId: string) => {
    setSelected((prev) =>
      prev.includes(projectId)
        ? prev.filter((id) => id !== projectId)
        : [...prev, projectId],
    );
  };

  const handleSave = async () => {
    const serverSet = new Set(serverAssignedIds);
    const draftSet = new Set(selected);
    const added = selected.filter((id) => !serverSet.has(id));
    const removed = pieceSet.isDefault
      ? []
      : serverAssignedIds.filter((id) => !draftSet.has(id));

    if (added.length === 0 && removed.length === 0) {
      onOpenChange(false);
      return;
    }

    const promises: Promise<unknown>[] = [];
    if (added.length > 0) {
      promises.push(
        assignMutation.mutateAsync({ id: pieceSet.id, projectIds: added }),
      );
    }
    if (removed.length > 0) {
      promises.push(
        removeMutation.mutateAsync({ id: pieceSet.id, projectIds: removed }),
      );
    }

    const { error } = await tryCatch(() => Promise.all(promises));
    if (error) {
      toast.error(t('Failed to save changes. Please try again.'));
      return;
    }
    onOpenChange(false);
  };

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 pb-6">
        <div className="shrink-0">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('Search {count} projects', {
              count: allProjects.length,
            })}
            data-testid="piece-set-projects-search"
          />
        </div>
        {visibleProjects.length === 0 ? (
          <div className="flex items-center justify-center rounded-lg border py-10 text-sm text-gray-11">
            {t('No projects found')}
          </div>
        ) : (
          <div className="flex flex-col overflow-clip rounded-lg border">
            {visibleProjects.map((project) => {
              const assigned = isAssignedToSet({ pieceSet, project });
              const checked = selected.includes(project.id);
              const locked = pieceSet.isDefault && assigned;
              return (
                <label
                  key={project.id}
                  data-testid={`piece-set-project-${project.id}`}
                  className={cn(
                    'flex h-11 shrink-0 items-center gap-3 border-b px-4 last:border-b-0',
                    locked ? 'cursor-not-allowed' : 'cursor-pointer',
                  )}
                >
                  <Checkbox
                    checked={checked}
                    disabled={locked}
                    onCheckedChange={() => toggleProject(project.id)}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {project.displayName}
                  </span>
                  <ProjectSetLabel
                    pieceSet={pieceSet}
                    project={project}
                    assigned={assigned}
                    checked={checked}
                    allPieceSets={allPieceSets}
                  />
                </label>
              );
            })}
          </div>
        )}
        {removedCount > 0 && (
          <p className="text-xs text-gray-11">
            {t('Unchecked projects move to {name}.', { name: defaultSetName })}
          </p>
        )}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t px-6 py-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={isSaving}
        >
          {t('Cancel')}
        </Button>
        <Button
          {...adminControl(AdminControl.PIECE_SETS_PROJECTS_SUBMIT)}
          data-testid="piece-set-projects-save"
          type="button"
          loading={isSaving}
          onClick={handleSave}
        >
          {t('Save')}
        </Button>
      </div>
    </>
  );
}

function ProjectSetLabel({
  pieceSet,
  project,
  assigned,
  checked,
  allPieceSets,
}: {
  pieceSet: PieceSet;
  project: ProjectWithLimits;
  assigned: boolean;
  checked: boolean;
  allPieceSets: PieceSet[];
}) {
  if (assigned) {
    return null;
  }
  const currentSetName = findCurrentSetName({
    project,
    pieceSets: allPieceSets,
  });
  if (checked) {
    return (
      <span className="shrink-0 truncate text-xs font-medium text-warning-11">
        {isNil(currentSetName)
          ? t('Moves from another set')
          : t('Moves from {name}', { name: currentSetName })}
      </span>
    );
  }
  if (isNil(currentSetName) || currentSetName === pieceSet.name) {
    return null;
  }
  return (
    <span className="shrink-0 truncate text-xs text-gray-11">
      {currentSetName}
    </span>
  );
}

function usePlatformProjects() {
  const { platform } = platformHooks.useCurrentPlatform();
  const query = projectHooks.useProjectsForPlatforms();
  const projects = useMemo<ProjectWithLimits[]>(
    () =>
      (query.data ?? [])
        .filter((entry) => entry.platformId === platform.id)
        .flatMap((entry) => entry.projects),
    [query.data, platform.id],
  );
  return {
    projects,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}

function useAllPieceSets() {
  const { platform } = platformHooks.useCurrentPlatform();
  return useQuery({
    queryKey: [...pieceSetKeys.all, 'every-page'],
    queryFn: async () => {
      const sets: PieceSet[] = [];
      let cursor: string | undefined = undefined;
      do {
        const page: SeekPage<PieceSet> = await pieceSetsApi.list({
          limit: 100,
          cursor,
        });
        sets.push(...page.data);
        cursor = page.next ?? undefined;
      } while (!isNil(cursor));
      return sets;
    },
    enabled: platform.plan.managePiecesEnabled,
  });
}

function isAssignedToSet({
  pieceSet,
  project,
}: {
  pieceSet: PieceSet;
  project: ProjectWithLimits;
}): boolean {
  if (pieceSet.isDefault) {
    return project.pieceSetId === pieceSet.id || isNil(project.pieceSetId);
  }
  return project.pieceSetId === pieceSet.id;
}

function findCurrentSetName({
  project,
  pieceSets,
}: {
  project: ProjectWithLimits;
  pieceSets: PieceSet[];
}): string | null {
  const currentSet = isNil(project.pieceSetId)
    ? pieceSets.find((set) => set.isDefault)
    : pieceSets.find((set) => set.id === project.pieceSetId);
  return currentSet?.name ?? null;
}

type PieceSetProjectsSheetProps = {
  pieceSet: PieceSet;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function summarizeProjects(projects: ProjectWithLimits[]): string {
  const names = projects.map((project) => project.displayName);
  if (names.length === 0) {
    return t('No projects yet');
  }
  if (names.length === 1) {
    return names[0];
  }
  if (names.length === 2) {
    return t('{first} and {second}', { first: names[0], second: names[1] });
  }
  if (names.length === 3) {
    return names.join(', ');
  }
  return t('{names} +{count}', {
    names: names.slice(0, 3).join(', '),
    count: names.length - 3,
  });
}
