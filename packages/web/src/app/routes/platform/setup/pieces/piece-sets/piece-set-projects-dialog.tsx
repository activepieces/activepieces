import {
  isNil,
  PieceSet,
  PROJECT_COLOR_PALETTE,
  ProjectWithLimits,
  tryCatch,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { adminLayout } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { FailureAlert } from '@/components/custom/failure-alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { pieceSetMutations, pieceSetQueries } from '@/features/piece-sets';
import { projectHooks } from '@/features/projects';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { sharedFailureReason } from '@/lib/bulk-delete-failure-toast';

type PieceSetProjectsDialogProps = {
  pieceSet: PieceSet;
};

const isAssignedToSet = ({
  pieceSet,
  project,
}: {
  pieceSet: PieceSet;
  project: ProjectWithLimits;
}) => {
  if (pieceSet.isDefault) {
    return project.pieceSetId === pieceSet.id || isNil(project.pieceSetId);
  }
  return project.pieceSetId === pieceSet.id;
};

function findCurrentSetName({
  project,
  pieceSets,
}: {
  project: ProjectWithLimits;
  pieceSets: PieceSet[];
}): string {
  const currentSet = isNil(project.pieceSetId)
    ? pieceSets.find((set) => set.isDefault)
    : pieceSets.find((set) => set.id === project.pieceSetId);
  return currentSet?.name ?? '';
}

const AssignProjectsForm = ({
  pieceSet,
  allProjects,
  serverAssignedIds,
  onOpenChange,
}: {
  pieceSet: PieceSet;
  allProjects: ProjectWithLimits[];
  serverAssignedIds: string[];
  onOpenChange: (open: boolean) => void;
}) => {
  const [selected, setSelected] = useState<string[]>(serverAssignedIds);
  const { data: pieceSetsPage } = pieceSetQueries.usePieceSets({ limit: 100 });
  const pieceSets = pieceSetsPage?.data ?? [];
  const movingCount = selected.filter(
    (id) => !serverAssignedIds.includes(id),
  ).length;
  const saveMutation = pieceSetMutations.useSaveProjects();
  const [failure, setFailure] = useState<SaveFailure | null>(null);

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
    const { data: result } = await tryCatch(() =>
      saveMutation.mutateAsync({ id: pieceSet.id, added, removed }),
    );
    if (isNil(result)) {
      return;
    }
    if (result.failed.length > 0) {
      setFailure(
        saveFailure({
          failedIds: result.failed.flatMap(({ item }) => item.projectIds),
          total: added.length + removed.length,
          reason: sharedFailureReason(result.failed),
          allProjects,
        }),
      );
      return;
    }
    toast.success(t('Your changes have been saved.'), { duration: 3000 });
    onOpenChange(false);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('Assigned projects')}</DialogTitle>
        <DialogDescription>
          {t('Choose which projects use this piece set.')}
        </DialogDescription>
      </DialogHeader>
      <Command className="rounded-md border">
        <CommandInput placeholder={t('Search projects')} />
        <CommandList className="max-h-72 overflow-y-auto">
          <CommandEmpty>{t('No projects found')}</CommandEmpty>
          <CommandGroup>
            {allProjects.map((project) => {
              const checked = selected.includes(project.id);
              const locked =
                pieceSet.isDefault && isAssignedToSet({ pieceSet, project });
              return (
                <CommandItem
                  key={project.id}
                  value={project.id}
                  keywords={[project.displayName]}
                  disabled={locked}
                  onSelect={() => toggleProject(project.id)}
                >
                  <Checkbox checked={checked} className="pointer-events-none" />
                  <span className="truncate">{project.displayName}</span>
                  {!isAssignedToSet({ pieceSet, project }) && (
                    <span className="ml-auto shrink-0 text-xs text-gray-11">
                      {t('Currently: {name}', {
                        name: findCurrentSetName({ project, pieceSets }),
                      })}
                    </span>
                  )}
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </Command>
      {movingCount > 0 && (
        <p className="text-xs text-warning-11">
          {t('projectsMovingFromOtherSets', { count: movingCount })}
        </p>
      )}
      {failure && (
        <FailureAlert
          title={failure.reason ? failure.title : undefined}
          reason={failure.reason ?? failure.title}
        />
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
        >
          {t('Cancel')}
        </Button>
        <Button
          {...adminControl(AdminControl.PIECE_SETS_PROJECTS_SUBMIT)}
          type="button"
          loading={saveMutation.isPending}
          onClick={handleSave}
        >
          {t('Save')}
        </Button>
      </DialogFooter>
    </>
  );
};

function saveFailure({
  failedIds,
  total,
  reason,
  allProjects,
}: {
  failedIds: string[];
  total: number;
  reason: string | undefined;
  allProjects: ProjectWithLimits[];
}): SaveFailure {
  const onlyFailed =
    failedIds.length === 1
      ? allProjects.find((project) => project.id === failedIds[0])
      : undefined;
  if (onlyFailed) {
    return {
      title: t("Couldn't update {project}", {
        project: onlyFailed.displayName,
      }),
      reason,
    };
  }
  if (failedIds.length === total) {
    return { title: t("Couldn't update projects"), reason };
  }
  return {
    title: t("Couldn't update {failed} of {total} projects", {
      failed: failedIds.length,
      total,
    }),
    reason,
  };
}

type SaveFailure = {
  title: string;
  reason: string | undefined;
};

export const PieceSetProjectsDialog = ({
  pieceSet,
}: PieceSetProjectsDialogProps) => {
  const [open, setOpen] = useState(false);
  const {
    data: platformsData,
    isLoading,
    isLoadingError,
    refetch,
  } = projectHooks.useProjectsForPlatforms();

  const allProjects = useMemo<ProjectWithLimits[]>(
    () => platformsData?.flatMap((p) => p.projects) ?? [],
    [platformsData],
  );

  const assignedProjects = useMemo(
    () =>
      allProjects.filter((project) => isAssignedToSet({ pieceSet, project })),
    [allProjects, pieceSet],
  );

  const serverAssignedIds = useMemo(
    () => assignedProjects.map((project) => project.id),
    [assignedProjects],
  );

  if (isLoadingError) {
    return (
      <DataFetchErrorState
        variant="inline"
        entity={t('projects')}
        onRetry={refetch}
      />
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          {...adminControl(AdminControl.PIECE_SETS_PROJECTS_OPEN)}
          data-testid="piece-set-projects-button"
          variant="field"
          role="combobox"
          disabled={isLoading}
          className="font-normal"
        >
          {assignedProjects.length === 0 ? (
            <span className="text-gray-11">{t('No projects assigned')}</span>
          ) : (
            <span className="flex items-center gap-2">
              <span className="flex items-center gap-0.5">
                {assignedProjects.slice(0, 3).map((project) => (
                  <span
                    key={project.id}
                    className="flex size-5 items-center justify-center rounded-md text-xs font-semibold"
                    style={{
                      backgroundColor:
                        PROJECT_COLOR_PALETTE[project.icon.color].color,
                      color:
                        PROJECT_COLOR_PALETTE[project.icon.color].textColor,
                    }}
                  >
                    {project.displayName.charAt(0).toUpperCase()}
                  </span>
                ))}
              </span>
              <span className="text-sm font-medium">
                {t('projectsAssignedCount', {
                  count: assignedProjects.length,
                })}
              </span>
            </span>
          )}
          <ChevronDown className="size-3.5 text-gray-11 shrink-0" />
        </Button>
      </DialogTrigger>
      <DialogContent className={adminLayout.dialog.md}>
        <AssignProjectsForm
          key={open ? 'open' : 'closed'}
          pieceSet={pieceSet}
          allProjects={allProjects}
          serverAssignedIds={serverAssignedIds}
          onOpenChange={setOpen}
        />
      </DialogContent>
    </Dialog>
  );
};
