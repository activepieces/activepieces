import { ErrorCode } from '@activepieces/core-utils';
import { PieceSelectionMode, PieceSet } from '@activepieces/shared';
import { t } from 'i18next';
import { Package } from 'lucide-react';
import { useEffect } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import {
  AdminPage,
  AdminPageHeader,
  SettingsPanel,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { pieceSetQueries, pieceSetUtils } from '@/features/piece-sets';
import { platformHooks } from '@/hooks/platform-hooks';
import { api } from '@/lib/api';

import { PieceSetActionsMenu } from './piece-set-actions-menu';
import { PieceSetPieces } from './piece-set-pieces-table';
import { PieceSetSettings } from './piece-set-settings';

const PieceSetNotFoundRedirect = () => {
  useEffect(() => {
    toast.error(t("Couldn't open piece set"), {
      id: 'piece-set-not-found',
      description: t('It may have been deleted.'),
    });
  }, []);
  return <Navigate to="/platform/pieces/piece-sets" replace />;
};

const PieceSetDetailsPage = () => {
  const { id } = useParams<{ id: string }>();
  const { platform } = platformHooks.useCurrentPlatform();
  const {
    data: pieceSet,
    isLoading,
    isLoadingError: isError,
    error,
    refetch,
  } = pieceSetQueries.usePieceSet(id ?? '');

  if (!platform.plan.managePiecesEnabled) {
    return <Navigate to="/platform/pieces/piece-sets" replace />;
  }

  if (api.isApError(error, ErrorCode.ENTITY_NOT_FOUND)) {
    return <PieceSetNotFoundRedirect />;
  }

  if (isError) {
    return (
      <AdminPage width="content">
        <AdminPageHeader back={backLink()} title={t('Piece set')} />
        <DataFetchErrorState entity={t('piece set')} onRetry={refetch} />
      </AdminPage>
    );
  }

  if (isLoading || !pieceSet) {
    return (
      <AdminPage width="content">
        <PieceSetDetailsSkeleton />
      </AdminPage>
    );
  }

  return (
    <AdminPage width="content">
      <AdminPageHeader
        back={backLink()}
        title={pieceSet.name}
        media={<PieceSetIconTile />}
        badge={
          pieceSetUtils.showsDefaultBadge(pieceSet) && (
            <Badge variant="secondary">{t('Default')}</Badge>
          )
        }
        description={describeMode(pieceSet)}
      >
        <PieceSetActionsMenu pieceSet={pieceSet} />
      </AdminPageHeader>
      <PieceSetSettings pieceSet={pieceSet} />
      <PieceSetPieces pieceSet={pieceSet} />
    </AdminPage>
  );
};

function PieceSetIconTile() {
  return (
    <div className="flex size-14 items-center justify-center rounded-xl border bg-gray-1">
      <Package className="size-6.5 text-accent-11" strokeWidth={1.6} />
    </div>
  );
}

function PieceSetDetailsSkeleton() {
  return (
    <div
      data-testid="piece-set-details-loading"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80" />
      </div>
      <SettingsPanel flush>
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex h-13 items-center gap-4 px-5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-48" />
          </div>
        ))}
      </SettingsPanel>
    </div>
  );
}

function backLink() {
  return { label: t('Piece sets'), to: '/platform/pieces/piece-sets' };
}

function describeMode(pieceSet: PieceSet): string {
  return pieceSet.config.pieces.mode === PieceSelectionMode.EXCLUDE_ALL
    ? t('Projects in this set can only use the pieces below.')
    : t('Projects in this set can use every piece except the blocked ones.');
}

PieceSetDetailsPage.displayName = 'PieceSetDetailsPage';
export { PieceSetDetailsPage };
