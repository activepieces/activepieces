import { isNil, Permission } from '@activepieces/core-utils';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { RotateCcw } from 'lucide-react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';

import { BackLink } from '@/components/custom/back-link';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { FormattedDate } from '@/components/custom/formatted-date';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  projectReleaseKeys,
  projectReleaseQueries,
} from '@/features/project-releases';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

import { ReleaseSource, releaseUtils } from './release-source';
import { useReleaseActions } from './use-release-actions';

const ViewRelease = () => {
  const { releaseId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { checkAccess } = useAuthorization();
  const canWrite = checkAccess(Permission.WRITE_PROJECT_RELEASE);
  const {
    data: release,
    isLoading,
    isError,
    refetch,
  } = projectReleaseQueries.useProjectRelease(releaseId || '', !!releaseId);
  const { startRollback, dialogs } = useReleaseActions({
    onApplied: () => {
      queryClient.invalidateQueries({ queryKey: projectReleaseKeys.all });
      navigate('/releases');
    },
  });

  if (!releaseId) {
    return <Navigate to="/releases" replace />;
  }

  if (!isLoading && !isError && isNil(release)) {
    return <Navigate to="/404" replace />;
  }

  return (
    <div
      className={cn(
        'flex w-full max-w-[720px] flex-col gap-8 pt-4 pb-8',
        DASHBOARD_CONTENT_PADDING_X,
      )}
    >
      <div className="flex flex-col gap-4">
        <BackLink label={t('Releases')} onClick={() => navigate('/releases')} />
        <div className="flex min-w-0 items-start justify-between gap-4">
          {isLoading ? (
            <Skeleton className="h-7 w-64" />
          ) : (
            <h1 className="min-w-0 break-words text-xl font-semibold tracking-tight text-gray-12 [text-wrap:balance]">
              {release?.name || t('Untitled')}
            </h1>
          )}
          {release && (
            <PermissionNeededTooltip hasPermission={canWrite}>
              <Button
                variant="outline"
                disabled={!canWrite}
                onClick={() => startRollback(release)}
              >
                <RotateCcw className="size-4" />
                {t('Roll back to this release')}
              </Button>
            </PermissionNeededTooltip>
          )}
        </div>
      </div>

      {isError && (
        <DataFetchErrorState entity={t('release')} onRetry={() => refetch()} />
      )}

      {isLoading && (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}

      {release && (
        <>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-8 gap-y-3 text-sm">
            <dt className="text-gray-11">{t('Source')}</dt>
            <dd className="min-w-0">
              <ReleaseSource type={release.type} />
            </dd>
            <dt className="text-gray-11">{t('Created by')}</dt>
            <dd className="min-w-0 break-words text-gray-12">
              {releaseUtils.authorName(release)}
              {release.importedByUser?.email && (
                <span className="text-gray-11">
                  {' · '}
                  {release.importedByUser.email}
                </span>
              )}
            </dd>
            <dt className="text-gray-11">{t('Created')}</dt>
            <dd className="text-gray-12 tabular-nums">
              <FormattedDate date={new Date(release.created)} includeTime />
            </dd>
          </dl>
          <section className="flex flex-col gap-2 border-t border-gray-6 pt-6">
            <h2 className="text-base font-semibold text-gray-12">
              {t('Description')}
            </h2>
            <p
              className={cn(
                'max-w-[65ch] whitespace-pre-wrap break-words text-sm',
                release.description ? 'text-gray-12' : 'text-gray-11',
              )}
            >
              {release.description || t('No description')}
            </p>
          </section>
        </>
      )}
      {dialogs}
    </div>
  );
};

export default ViewRelease;
