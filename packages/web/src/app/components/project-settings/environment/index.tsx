import { isNil, Permission, tryCatch } from '@activepieces/core-utils';
import { t } from 'i18next';
import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { LockedFeatureGuard } from '@/app/components/locked-feature-guard';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { internalErrorMessage } from '@/components/ui/sonner';
import { Switch } from '@/components/ui/switch';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  ConnectGitDialog,
  gitSyncHooks,
  gitSyncMutations,
} from '@/features/project-releases';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { api } from '@/lib/api';

export function GitSyncSettings() {
  const { platform } = platformHooks.useCurrentPlatform();
  const { project } = projectCollectionUtils.useCurrentProject();
  const { checkAccess } = useAuthorization();
  const environmentsEnabled = platform.plan.environmentsEnabled;
  const canWriteProject = checkAccess(Permission.WRITE_PROJECT);

  const setReleases = async (releasesEnabled: boolean) => {
    const transaction = projectCollectionUtils.update(project.id, {
      releasesEnabled,
    });
    const { error } = await tryCatch(() => transaction.isPersisted.promise);
    if (!isNil(error)) {
      toast.error(api.extractServerErrorMessage(error, internalErrorMessage()));
    }
  };

  return (
    <LockedFeatureGuard
      featureKey="ENVIRONMENT"
      locked={!environmentsEnabled}
      lockTitle={t('Unlock Git sync')}
      lockDescription={t(
        'Deploy flows across development, staging and production with version control.',
      )}
    >
      <div className="flex flex-col">
        <GitRepositoryRow projectId={project.id} />
        <SettingRow
          settingId="space.releases"
          title={t('Releases')}
          description={
            project.releasesEnabled ? (
              <>
                {t('Create and apply releases in this space.')}{' '}
                <Link
                  to={`/projects/${project.id}/releases`}
                  className="text-accent-11 underline-offset-4 hover:underline"
                >
                  {t('Open releases')}
                </Link>
              </>
            ) : (
              t('Create and apply releases in this space.')
            )
          }
          control={
            <NeedsAccess allowed={canWriteProject}>
              <Switch
                aria-label={t('Releases')}
                checked={project.releasesEnabled}
                disabled={!canWriteProject}
                onCheckedChange={setReleases}
              />
            </NeedsAccess>
          }
        />
      </div>
    </LockedFeatureGuard>
  );
}

function GitRepositoryRow({ projectId }: { projectId: string }) {
  const { platform } = platformHooks.useCurrentPlatform();
  const { checkAccess } = useAuthorization();
  const canWrite = checkAccess(Permission.WRITE_PROJECT_RELEASE);
  const { gitSync, isLoading, refetch } = gitSyncHooks.useGitSync(
    projectId,
    platform.plan.environmentsEnabled,
  );
  const { mutateAsync: disconnect } = gitSyncMutations.useDisconnectGitSync({
    onSuccess: () => {
      refetch();
      toast.success(t('Git repository disconnected'));
    },
  });

  return (
    <SettingRow
      settingId="space.git"
      title={t('Git repository')}
      description={
        isLoading ? (
          <Skeleton className="h-4 w-48" />
        ) : gitSync ? (
          <span className="flex flex-col gap-1">
            <GitValue label={t('Repository')} value={gitSync.remoteUrl} />
            <GitValue label={t('Branch')} value={gitSync.branch} />
            <GitValue label={t('Folder')} value={gitSync.slug} />
          </span>
        ) : (
          t('Not connected')
        )
      }
      control={
        isLoading ? null : !canWrite ? (
          <NeedsAccess allowed={false}>
            <Button variant="outline" disabled>
              {gitSync ? t('Disconnect') : t('Connect Git')}
            </Button>
          </NeedsAccess>
        ) : gitSync ? (
          <ConfirmationDeleteDialog
            title={t('Disconnect Git repository')}
            message={t(
              'Releases in this project stop syncing with {repository}. Flows in this project are not changed.',
              { repository: gitSync.remoteUrl },
            )}
            buttonText={t('Disconnect')}
            isDanger
            showToast={false}
            mutationFn={async () => {
              await disconnect(gitSync.id);
            }}
          >
            <Button variant="outline">{t('Disconnect')}</Button>
          </ConfirmationDeleteDialog>
        ) : (
          <ConnectGitDialog showButton={true} />
        )
      }
    />
  );
}

function NeedsAccess({
  allowed,
  children,
}: {
  allowed: boolean;
  children: ReactNode;
}) {
  if (allowed) {
    return children;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="inline-flex rounded-lg">
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent>{t('Ask a project admin for access.')}</TooltipContent>
    </Tooltip>
  );
}

function GitValue({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex min-w-0 gap-2">
      <span className="w-20 shrink-0">{label}</span>
      <span className="min-w-0 truncate font-mono text-xs leading-5 text-gray-12">
        {value}
      </span>
    </span>
  );
}

function SettingRow({
  settingId,
  title,
  description,
  control,
}: {
  settingId: string;
  title: string;
  description: ReactNode;
  control: ReactNode;
}) {
  return (
    <div
      data-setting-id={settingId}
      className="flex items-start justify-between gap-6 border-b border-gray-6 py-4 first:pt-0 last:border-b-0"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-sm font-medium text-gray-12">{title}</span>
        <div className="text-sm text-gray-11">{description}</div>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}
