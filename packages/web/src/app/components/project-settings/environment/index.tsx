import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { useState } from 'react';
import { toast } from 'sonner';

import { SettingsRow } from '@/app/components/admin';
import { LockedFeatureGuard } from '@/app/components/locked-feature-guard';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { LoadingSpinner } from '@/components/custom/spinner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  ConnectGitDialog,
  gitSyncHooks,
  gitSyncMutations,
} from '@/features/project-releases';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';

const EnvironmentSettings = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const { project } = projectCollectionUtils.useCurrentProject();
  const unlocked = platform.plan.environmentsEnabled;
  const [connectOpen, setConnectOpen] = useState(false);

  const { checkAccess } = useAuthorization();
  const canWriteGit = checkAccess(Permission.WRITE_PROJECT_RELEASE);
  const canWriteProject = checkAccess(Permission.WRITE_PROJECT);
  const { gitSync, isLoading, isError, refetch } = gitSyncHooks.useGitSync(
    authenticationSession.getProjectId()!,
    unlocked,
  );

  const { mutateAsync: disconnect } = gitSyncMutations.useDisconnectGitSync({
    onSuccess: () => {
      refetch();
      toast.success(t('Git Connection Removed'), {
        duration: 3000,
      });
    },
  });

  return (
    <LockedFeatureGuard
      featureKey="ENVIRONMENT"
      locked={!unlocked}
      lockTitle={t('Enable Environments')}
      lockDescription={t(
        'Deploy flows across development, staging and production environments with version control and team collaboration',
      )}
    >
      <div className="flex flex-col gap-3 pb-6">
        <SettingsRow
          title={
            <span className="flex items-center gap-2">
              {t('Git')}
              {gitSync && (
                <Badge variant="success" className="gap-1.5">
                  <span className="size-1.5 rounded-full bg-current" />
                  {t('Connected')}
                </Badge>
              )}
            </span>
          }
          description={t("Push and pull this project's flows to a repository.")}
          className="px-0 py-4.5"
        >
          {isLoading ? (
            <LoadingSpinner className="size-5" />
          ) : isError ? (
            <DataFetchErrorState
              entity={t('Git')}
              onRetry={refetch}
              variant="inline"
            />
          ) : !canWriteGit ? null : gitSync ? (
            <ConfirmationDeleteDialog
              title={t('Disconnect Git?')}
              message={t(
                'Flows stay in this project. Push and pull stop until you reconnect.',
              )}
              buttonText={t('Disconnect')}
              mutationFn={async () => {
                await disconnect(gitSync.id);
              }}
            >
              <Button variant="outline" size="sm" className="text-danger-11">
                {t('Disconnect')}
              </Button>
            </ConfirmationDeleteDialog>
          ) : (
            <Button size="sm" onClick={() => setConnectOpen(true)}>
              {t('Connect Git')}
            </Button>
          )}
        </SettingsRow>
        {gitSync && (
          <dl className="grid grid-cols-[136px_1fr] rounded-lg border border-gray-6 text-[13px] max-md:grid-cols-1">
            {[
              { label: t('Repository'), value: gitSync.remoteUrl },
              { label: t('Branch'), value: gitSync.branch },
              { label: t('Project folder'), value: gitSync.slug },
            ].map(({ label, value }) => (
              <div
                key={label}
                className="col-span-full grid grid-cols-subgrid items-center border-b border-gray-5 px-3.5 py-3 last:border-b-0 max-md:gap-0.5"
              >
                <dt className="text-gray-11">{label}</dt>
                <dd className="truncate font-mono" title={value}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <div className="border-t border-gray-5">
          <SettingsRow
            title={<label htmlFor="releases-enabled">{t('Releases')}</label>}
            description={t('Create and manage project releases.')}
            className="px-0 py-4.5"
          >
            <Switch
              id="releases-enabled"
              checked={project.releasesEnabled}
              disabled={!canWriteProject}
              onCheckedChange={(releasesEnabled) =>
                projectCollectionUtils.update(project.id, { releasesEnabled })
              }
            />
          </SettingsRow>
        </div>
        {connectOpen && (
          <ConnectGitDialog open={connectOpen} setOpen={setConnectOpen} />
        )}
      </div>
    </LockedFeatureGuard>
  );
};

export { EnvironmentSettings };
