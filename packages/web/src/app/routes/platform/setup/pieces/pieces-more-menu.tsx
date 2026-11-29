import { ApFlagId, PieceSyncMode } from '@activepieces/shared';
import { t } from 'i18next';
import { Download, Ellipsis, RefreshCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { platformPiecesMutations } from '@/features/platform-admin';
import { flagsHooks } from '@/hooks/flags-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { useDownloadPiecesReport } from './download-pieces-report';

export const PiecesMoreMenu = () => {
  const { data: piecesSyncMode } = flagsHooks.useFlag<string>(
    ApFlagId.PIECES_SYNC_MODE,
  );
  const { mutate: syncPieces, isPending: isSyncing } =
    platformPiecesMutations.useSyncPieces();
  const { mutate: downloadReport, isPending: isDownloading } =
    useDownloadPiecesReport();

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={t('More actions')}
          loading={isSyncing || isDownloading}
        >
          <Ellipsis className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          {...adminControl(AdminControl.PIECES_REPORT_RUN)}
          onSelect={() => downloadReport()}
        >
          <Download className="size-4" />
          {t('Download usage report')}
        </DropdownMenuItem>
        {piecesSyncMode === PieceSyncMode.OFFICIAL_AUTO && (
          <DropdownMenuItem
            {...adminControl(AdminControl.PIECES_SYNC_RUN)}
            onSelect={() => syncPieces()}
          >
            <RefreshCcw className="size-4" />
            {t('Sync from cloud')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
