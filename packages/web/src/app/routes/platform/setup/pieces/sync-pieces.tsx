import { ApFlagId, PieceSyncMode } from '@activepieces/shared';
import { t } from 'i18next';
import { RefreshCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { platformPiecesMutations } from '@/features/platform-admin';
import { flagsHooks } from '@/hooks/flags-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

const SyncPiecesButton = () => {
  const { data: piecesSyncMode } = flagsHooks.useFlag<string>(
    ApFlagId.PIECES_SYNC_MODE,
  );
  const { mutate: syncPieces, isPending } =
    platformPiecesMutations.useSyncPieces();

  return (
    <>
      {piecesSyncMode === PieceSyncMode.OFFICIAL_AUTO && (
        <Button
          {...adminControl(AdminControl.PIECES_SYNC_RUN)}
          variant={'outline'}
          onClick={() => syncPieces()}
          loading={isPending}
          size={'sm'}
        >
          <RefreshCcw />
          <span className="max-sm:sr-only">{t('Sync from cloud')}</span>
        </Button>
      )}
    </>
  );
};

SyncPiecesButton.displayName = 'SyncPiecesButton';
export { SyncPiecesButton };
