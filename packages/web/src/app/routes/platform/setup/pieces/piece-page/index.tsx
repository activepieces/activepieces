import {
  ApEdition,
  ApFlagId,
  PieceAudienceFilter,
  PieceType,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import {
  AdminEmpty,
  AdminPage,
  AdminPageHeader,
  SettingsPanel,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { pieceCacheUtils, PieceIcon, piecesHooks } from '@/features/pieces';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';

import { piecesV5Keys, piecesV5Queries } from '../pieces-v5-api';

import {
  formatCapabilityCounts,
  pieceCapabilityCounts,
  PieceCapabilitiesSheet,
} from './piece-capabilities-sheet';
import { PieceConnectionsSection } from './piece-connections-section';
import { usePieceConnectSummary, PieceOAuthSheet } from './piece-oauth-sheet';
import { PiecePageMenu } from './piece-page-menu';
import { PiecePageFactRow } from './piece-page-rows';
import { PieceSetsSection } from './piece-sets-section';

export function PiecePage() {
  const { pieceName = '' } = useParams<{ pieceName: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const { pieceModel, isLoading, isError, isNotFound, refetch } =
    piecesHooks.usePiece({
      name: pieceName,
      audience: PieceAudienceFilter.ALL,
    });
  const { data: connectionCounts } = piecesV5Queries.useConnectionCounts();
  const [oauthOpen, setOauthOpen] = useState(false);
  const [capabilitiesOpen, setCapabilitiesOpen] = useState(false);
  const back = { label: t('Pieces'), to: '/platform/pieces' };

  if (isLoading) {
    return (
      <AdminPage width="content">
        <AdminPageHeader
          back={back}
          title={<Skeleton className="h-8 w-48" />}
        />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </AdminPage>
    );
  }

  if (isNotFound || (!isError && !pieceModel)) {
    return (
      <AdminPage width="content">
        <AdminPageHeader back={back} title={t('Piece not found')} />
        <AdminEmpty
          title={t('This piece does not exist')}
          description={t('It may have been deleted.')}
        />
      </AdminPage>
    );
  }

  if (isError || !pieceModel) {
    return (
      <AdminPage width="content">
        <AdminPageHeader back={back} title={t('Piece')} />
        <DataFetchErrorState entity={t('piece')} onRetry={refetch} />
      </AdminPage>
    );
  }

  const piece = pieceModel;
  const isCustom = piece.pieceType === PieceType.CUSTOM;

  return (
    <AdminPage width="content">
      <AdminPageHeader
        back={back}
        media={
          <PieceIcon
            size="xl"
            border={true}
            displayName={piece.displayName}
            logoUrl={piece.logoUrl}
            showTooltip={false}
          />
        }
        title={piece.displayName}
        description={
          isCustom ? (
            t('Custom piece · v{version}', { version: piece.version })
          ) : piece.description ? (
            <span className="line-clamp-2">{piece.description}</span>
          ) : undefined
        }
      >
        <PiecePageMenu
          piece={piece}
          onInstalled={() => {
            pieceCacheUtils.invalidatePieceCaches(queryClient);
            refetch();
          }}
          onDeleted={() => {
            pieceCacheUtils.invalidatePieceCaches(queryClient);
            queryClient
              .invalidateQueries({ queryKey: piecesV5Keys.connectionCounts })
              .catch(() => undefined);
            navigate('/platform/pieces');
          }}
        />
      </AdminPageHeader>
      <SettingsPanel flush>
        <HowPeopleConnectRow
          piece={piece}
          configurable={edition !== ApEdition.COMMUNITY}
          onOpen={() => setOauthOpen(true)}
        />
        <PiecePageFactRow
          label={t('What {piece} can do', { piece: piece.displayName })}
          value={formatCapabilityCounts(pieceCapabilityCounts(piece))}
          onClick={() => setCapabilitiesOpen(true)}
        />
      </SettingsPanel>
      <PieceSetsSection piece={piece} />
      <PieceConnectionsSection
        piece={piece}
        total={connectionCounts?.get(piece.name)?.total}
      />
      <PieceOAuthSheet
        piece={piece}
        open={oauthOpen}
        onOpenChange={setOauthOpen}
        disabled={!platform.plan.managePiecesEnabled}
      />
      <PieceCapabilitiesSheet
        piece={piece}
        open={capabilitiesOpen}
        onOpenChange={setCapabilitiesOpen}
      />
    </AdminPage>
  );
}

function HowPeopleConnectRow({
  piece,
  configurable,
  onOpen,
}: {
  piece: Parameters<typeof usePieceConnectSummary>[0];
  configurable: boolean;
  onOpen: () => void;
}) {
  const { label, oauthConfigurable } = usePieceConnectSummary(piece);
  return (
    <PiecePageFactRow
      label={t('How people connect')}
      value={label}
      onClick={oauthConfigurable && configurable ? onOpen : undefined}
    />
  );
}
