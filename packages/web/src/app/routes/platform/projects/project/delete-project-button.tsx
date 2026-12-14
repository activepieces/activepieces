import { SeekPage } from '@activepieces/core-utils';
import { ProjectWithLimits } from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Trash } from 'lucide-react';
import React from 'react';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { projectCollectionUtils } from '@/features/projects';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { authenticationSession } from '@/lib/authentication-session';

import { platformProjectQueries } from './platform-project-queries';

export function DeleteProjectButton({
  project,
  isDefaultProject,
  onDeleted,
}: {
  project: ProjectWithLimits;
  isDefaultProject: boolean;
  onDeleted: () => void;
}) {
  const queryClient = useQueryClient();
  const blockedReason = isDefaultProject
    ? t(
        "Default projects can't be deleted. Remove them from default projects first.",
      )
    : project.id === authenticationSession.getProjectId()
    ? t('Cannot delete active project, switch to another project first')
    : null;

  if (blockedReason !== null) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0}>
            <DeleteButton disabled />
          </span>
        </TooltipTrigger>
        <TooltipContent side="left" className="max-w-64">
          {blockedReason}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <ConfirmationDeleteDialog
      title={t('Delete project')}
      message={t(
        '{name} and all its data will be permanently deleted: {count, plural, one {# flow} other {# flows}}, their runs, connections and tables.',
        { name: project.displayName, count: project.analytics.totalFlows },
      )}
      confirmText={project.displayName}
      buttonText={t('Delete project')}
      showToast
      entityName={project.displayName}
      successVerb="deleted"
      errorTitle={t("Couldn't delete the project")}
      controlId={AdminControl.PROJECTS_DELETE_CONFIRM}
      mutationFn={async () => {
        if (project.id === authenticationSession.getProjectId()) {
          throw new Error(
            t('Cannot delete active project, switch to another project first'),
          );
        }
        const failures = await projectCollectionUtils.delete([project]);
        if (failures.length > 0) {
          throw failures[0].error;
        }
        queryClient.setQueriesData<SeekPage<ProjectWithLimits>>(
          { queryKey: platformProjectQueries.keys.pages },
          (page) =>
            page && {
              ...page,
              data: page.data.filter(({ id }) => id !== project.id),
            },
        );
        onDeleted();
        await queryClient.invalidateQueries({
          queryKey: platformProjectQueries.keys.pages,
        });
        queryClient.removeQueries({
          queryKey: platformProjectQueries.keys.one(project.id),
        });
      }}
    >
      <DeleteButton {...adminControl(AdminControl.PROJECTS_DELETE_OPEN)} />
    </ConfirmationDeleteDialog>
  );
}

function DeleteButton(props: React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      variant="outline"
      className="text-danger-11 hover:text-danger-11"
      {...props}
    >
      <Trash className="size-4" />
      {t('Delete project')}
    </Button>
  );
}
