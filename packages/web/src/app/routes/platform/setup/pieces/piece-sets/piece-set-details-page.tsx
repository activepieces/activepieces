import { ErrorCode, SeekPage } from '@activepieces/core-utils';
import {
  PieceSelection,
  PieceSelectionMode,
  PieceSet,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { Trans } from 'react-i18next';
import { Navigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import {
  AdminPage,
  AdminPageHeader,
  SettingsPanel,
  SettingsRow,
  adminPageResources,
  adminSurface,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  pieceSetKeys,
  pieceSetMutations,
  pieceSetQueries,
} from '@/features/piece-sets';
import { piecesHooks } from '@/features/pieces';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { api } from '@/lib/api';

import { PieceSetPiecesTable } from './piece-set-pieces-table';
import { PieceSetProjectsDialog } from './piece-set-projects-dialog';
import { RequiredActionsTab } from './required-actions-tab';
import { useRequiredActionsGroupedByPiece } from './use-required-actions-grouped-by-piece';

const PieceSetNotFoundRedirect = ({ id }: { id: string }) => {
  const queryClient = useQueryClient();
  useEffect(() => {
    const name = queryClient
      .getQueriesData<SeekPage<PieceSet>>({
        queryKey: [...pieceSetKeys.all, 'page'],
      })
      .flatMap(([, page]) => page?.data ?? [])
      .find((set) => set.id === id)?.name;
    toast.error(
      name ? (
        <Trans
          i18nKey="<b>{name}</b> no longer exists"
          values={{ name }}
          components={{ b: <span className="font-semibold" /> }}
        />
      ) : (
        t("Couldn't open piece set")
      ),
      {
        id: 'piece-set-not-found',
        description: t('It may have been deleted.'),
      },
    );
  }, [id, queryClient]);
  return <Navigate to="/platform/pieces/piece-sets" replace />;
};

const PieceSetDetailsPage = () => {
  const { id } = useParams<{ id: string }>();
  const { platform } = platformHooks.useCurrentPlatform();
  const {
    data: pieceSet,
    isLoading,
    isLoadingError,
    error,
    refetch,
  } = pieceSetQueries.usePieceSet(id ?? '');
  const { pieces, isLoading: piecesLoading } = piecesHooks.usePieces({
    includeHidden: true,
    isTableQuery: true,
    skipProjectFilter: true,
  });
  const { mutate: updateSet } = pieceSetMutations.useUpdatePieceSet();
  const isNotFound = api.isApError(error, ErrorCode.ENTITY_NOT_FOUND);

  const handleToggle = (value: boolean) => {
    if (!pieceSet || !pieces) return;
    updateSet({
      id: pieceSet.id,
      request: {
        pieces: flipSelectionMode({
          current: pieceSet.config.pieces,
          include: value,
          knownPieceNames: pieces.map((p) => p.name),
        }),
      },
    });
  };

  if (!platform.plan.managePiecesEnabled) {
    return <Navigate to="/platform/pieces/piece-sets" replace />;
  }

  if (isNotFound) {
    return <PieceSetNotFoundRedirect id={id ?? ''} />;
  }

  const back = { label: t('Piece Sets'), to: '/platform/pieces/piece-sets' };

  if (isLoadingError) {
    return (
      <AdminPage fill>
        <AdminPageHeader back={back} title={null} />
        <DataFetchErrorState
          entity={t('piece set')}
          onRetry={refetch}
          className={adminSurface.card}
        />
      </AdminPage>
    );
  }

  if (isLoading || !pieceSet) {
    return (
      <div className="flex items-center justify-center flex-1">
        <Loader2 className="size-6 animate-spin text-gray-11" />
      </div>
    );
  }

  return (
    <AdminPage fill>
      <AdminPageHeader
        back={back}
        title={pieceSet.name}
        badge={
          pieceSet.isDefault && (
            <Badge variant="secondary">{t('Default')}</Badge>
          )
        }
        description={t(
          'Determine which actions and triggers assigned projects can add to their flows.',
        )}
        resources={adminPageResources.pieces}
      />

      <Tabs
        defaultValue="pieces"
        className="flex min-h-0 w-full flex-1 flex-col gap-6"
      >
        <TabsList
          variant="outline"
          className="w-full shrink-0 justify-start border-b border-gray-6"
        >
          <TabsTrigger variant="outline" value="pieces">
            {t('Pieces')}
          </TabsTrigger>
          <TabsTrigger variant="outline" value="requiredActions">
            {t('Required actions')}
            <RequiredActionsCountBadge pieceSet={pieceSet} />
          </TabsTrigger>
        </TabsList>

        <TabsContent
          value="pieces"
          className="mt-0 flex min-h-0 flex-1 flex-col gap-6 data-[state=inactive]:hidden"
        >
          <SettingsPanel flush className="shrink-0">
            <SettingsRow title={t('Assigned projects')}>
              <PieceSetProjectsDialog pieceSet={pieceSet} />
            </SettingsRow>
            <SettingsRow
              title={t('Include new pieces')}
              description={t(
                'Applies only to pieces that don’t exist yet — actions are governed per piece below.',
              )}
            >
              <Switch
                {...adminControl(AdminControl.PIECE_SETS_NEW_PIECES_TOGGLE)}
                data-testid="piece-set-include-new-pieces"
                aria-label={t('Include new pieces')}
                checked={
                  pieceSet.config.pieces.mode === PieceSelectionMode.INCLUDE_ALL
                }
                disabled={piecesLoading}
                onCheckedChange={handleToggle}
              />
            </SettingsRow>
          </SettingsPanel>
          <PieceSetPiecesTable pieceSet={pieceSet} />
        </TabsContent>

        <TabsContent
          value="requiredActions"
          className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
        >
          <RequiredActionsTab pieceSet={pieceSet} />
        </TabsContent>
      </Tabs>
    </AdminPage>
  );
};

function flipSelectionMode({
  current,
  include,
  knownPieceNames,
}: {
  current: PieceSelection;
  include: boolean;
  knownPieceNames: string[];
}): PieceSelection {
  const excluded = new Set(current.exceptions);
  return {
    mode: include
      ? PieceSelectionMode.INCLUDE_ALL
      : PieceSelectionMode.EXCLUDE_ALL,
    exceptions: knownPieceNames.filter((name) => !excluded.has(name)),
  };
}

function RequiredActionsCountBadge({ pieceSet }: { pieceSet: PieceSet }) {
  const { actionsInLatestPieceVersionCount: count, isLoadingError } =
    useRequiredActionsGroupedByPiece({
      actions: pieceSet.config.requiredActions.actions,
    });
  if (count === 0 || isLoadingError) {
    return null;
  }
  return (
    <Badge variant="secondary" className="ml-2">
      {count}
    </Badge>
  );
}

PieceSetDetailsPage.displayName = 'PieceSetDetailsPage';
export { PieceSetDetailsPage };
