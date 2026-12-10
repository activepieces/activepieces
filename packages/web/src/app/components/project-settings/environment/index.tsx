import { Permission } from '@activepieces/core-utils';
import { PlatformRole, ProjectType } from '@activepieces/shared';
import { t } from 'i18next';
import { ReactNode } from 'react';
import { toast } from 'sonner';

import { LockedFeatureGuard } from '@/app/components/locked-feature-guard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  ConnectGitDialog,
  gitSyncHooks,
  gitSyncMutations,
} from '@/features/project-releases';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';

export function GitSyncSettings() {
  const { platform } = platformHooks.useCurrentPlatform();
  const { project } = projectCollectionUtils.useCurrentProject();
  const { checkAccess } = useAuthorization();
  const platformRole = userHooks.getCurrentUserPlatformRole();
  const environmentsEnabled = platform.plan.environmentsEnabled;
  const showSensitive =
    environmentsEnabled &&
    (project.type === ProjectType.TEAM ||
      (platform.plan.embeddingEnabled && platformRole === PlatformRole.ADMIN));
  const canReadReleases = checkAccess(Permission.READ_PROJECT_RELEASE);

  return (
    <div className="flex flex-col">
      {showSensitive && (
        <SettingRow
          title={t('Sensitive project')}
          description={t('Publishing a flow in this project needs approval.')}
          control={
            <Switch
              data-testid="project-settings-sensitive"
              aria-label={t('Sensitive project')}
              checked={!!project.sensitive}
              disabled={!checkAccess(Permission.WRITE_PROJECT)}
              onCheckedChange={(sensitive) => {
                projectCollectionUtils.update(project.id, { sensitive });
                toast.success(t('Changes saved'));
              }}
            />
          }
        />
      )}
      {canReadReleases && (
        <LockedFeatureGuard
          featureKey="ENVIRONMENT"
          locked={!environmentsEnabled}
          lockTitle={t('Unlock Git sync')}
          lockDescription={t(
            'Deploy flows across development, staging and production with version control.',
          )}
        >
          <GitRepositoryRow projectId={project.id} />
          <SettingRow
            title={t('Releases')}
            description={t('Create and apply releases in this project.')}
            control={
              <Switch
                aria-label={t('Releases')}
                checked={project.releasesEnabled}
                onCheckedChange={(releasesEnabled) =>
                  projectCollectionUtils.update(project.id, { releasesEnabled })
                }
              />
            }
          />
        </LockedFeatureGuard>
      )}
    </div>
  );
}

function GitRepositoryRow({ projectId }: { projectId: string }) {
  const { platform } = platformHooks.useCurrentPlatform();
  const { gitSync, isLoading, refetch } = gitSyncHooks.useGitSync(
    projectId,
    platform.plan.environmentsEnabled,
  );
  const { mutate: disconnect, isPending } =
    gitSyncMutations.useDisconnectGitSync({
      onSuccess: () => {
        refetch();
        toast.success(t('Git repository disconnected'));
      },
    });

  return (
    <SettingRow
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
        isLoading ? null : gitSync ? (
          <Button
            variant="outline"
            loading={isPending}
            onClick={() => disconnect(gitSync.id)}
          >
            {t('Disconnect')}
          </Button>
        ) : (
          <ConnectGitDialog showButton={true} />
        )
      }
    />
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
  title,
  description,
  control,
}: {
  title: string;
  description: ReactNode;
  control: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6 border-b border-gray-6 py-4 first:pt-0 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-sm font-medium text-gray-12">{title}</span>
        <div className="text-sm text-gray-11">{description}</div>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}
