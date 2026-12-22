import {
  isNil,
  PieceSet,
  PieceUsageFlow,
  ProjectWithLimits,
  tryCatch,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { adminLayout } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { FailureAlert } from '@/components/custom/failure-alert';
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
  pieceSetMutations,
  pieceSetQueries,
  pieceSetUtils,
  pieceUsageQueries,
  SaveProjectsFailure,
} from '@/features/piece-sets';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { sharedFailureReason } from '@/lib/bulk-delete-failure-toast';
import { cn } from '@/lib/utils';

import { piecesV5Queries } from '../pieces-v5-api';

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
  isLoadingError: boolean;
  isError: boolean;
  refetch: () => Promise<unknown>;
} {
  const {
    projects: allProjects,
    isLoading,
    isLoadingError,
    isError,
    refetch,
  } = pieceSetQueries.usePlatformProjects();
  const projects = useMemo(
    () =>
      allProjects.filter((project) =>
        pieceSetUtils.isProjectInSet({ pieceSet, project }),
      ),
    [allProjects, pieceSet],
  );
  return { projects, isLoading, isLoadingError, isError, refetch };
}

export function useLiveFlowsInSet({
  pieceName,
  pieceSet,
  enabled,
}: {
  pieceName: string;
  pieceSet: PieceSet;
  enabled: boolean;
}): LiveFlowsInSet {
  const assignedProjects = usePieceSetAssignedProjects(pieceSet);
  const usage = pieceUsageQueries.usePieceUsage({ pieceName, enabled });
  const projectIds = new Set(
    assignedProjects.projects.map((project) => project.id),
  );
  const flows = (usage.data?.flows ?? []).filter(
    (flow) => flow.published && projectIds.has(flow.projectId),
  );
  return {
    flows,
    isLoading: usage.isLoading || assignedProjects.isLoading,
    isError: usage.isError || assignedProjects.isError,
    refetch: () => Promise.all([usage.refetch(), assignedProjects.refetch()]),
  };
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
  } = pieceSetQueries.usePlatformProjects();
  const { data: allPieceSets, isLoading: setsLoading } =
    piecesV5Queries.useAllPieceSets();

  const serverAssignedIds = useMemo(
    () =>
      allProjects
        .filter((project) =>
          pieceSetUtils.isProjectInSet({ pieceSet, project }),
        )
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
  const saveMutation = pieceSetMutations.useSaveProjects();
  const isSaving = saveMutation.isPending;
  const [failure, setFailure] = useState<SaveProjectsFailure | null>(null);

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

    setFailure(null);
    const { data: result, error } = await tryCatch(() =>
      saveMutation.mutateAsync({ id: pieceSet.id, added, removed }),
    );
    if (error) {
      return;
    }
    if (result.failed.length > 0) {
      setFailure(
        pieceSetUtils.saveProjectsFailure({
          failedIds: result.failed.flatMap(({ item }) => item.projectIds),
          total: added.length + removed.length,
          reason: sharedFailureReason(result.failed),
          projects: allProjects,
        }),
      );
      return;
    }
    toast.success(t('Your changes have been saved.'), { duration: 3000 });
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
              const assigned = pieceSetUtils.isProjectInSet({
                pieceSet,
                project,
              });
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
        {failure && (
          <FailureAlert
            title={failure.reason ? failure.title : undefined}
            reason={failure.reason ?? failure.title}
          />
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

export type LiveFlowsInSet = {
  flows: PieceUsageFlow[];
  isLoading: boolean;
  isError: boolean;
  refetch: () => Promise<unknown>;
};
