import { PieceMetadataModel } from '@activepieces/pieces-framework';
import { isNil, PieceScope, PieceType } from '@activepieces/shared';
import { t } from 'i18next';
import { Ellipsis, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LockedGem } from '@/features/billing';
import { InstallPieceDialog } from '@/features/pieces';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { DeleteCustomPieceDialog } from './delete-custom-piece-dialog';

export function PiecePageMenu({
  piece,
  onInstalled,
  onDeleted,
}: {
  piece: PieceMetadataModel;
  onInstalled: () => void;
  onDeleted: () => void;
}) {
  const { platform } = platformHooks.useCurrentPlatform();
  const [installOpen, setInstallOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const isCustom = piece.pieceType === PieceType.CUSTOM;
  const canInstall = platform.plan.customPiecesEnabled;
  const canDelete =
    !isNil(piece.id) &&
    (platform.plan.customPiecesEnabled || platform.plan.managePiecesEnabled);

  if (!isCustom) {
    return null;
  }

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label={t('More actions')}>
            <Ellipsis className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            {...adminControl(AdminControl.PIECES_INSTALL_OPEN)}
            disabled={!canInstall}
            onSelect={() => setInstallOpen(true)}
          >
            <Upload className="size-4" />
            {t('Install new version')}
            {!canInstall && <LockedGem className="text-accent-11" />}
          </DropdownMenuItem>
          <DropdownMenuItem
            {...adminControl(AdminControl.PIECES_DELETE_OPEN)}
            variant="destructive"
            disabled={!canDelete}
            onSelect={() => setDeleteOpen(true)}
          >
            <Trash2 className="size-4" />
            {t('Delete piece')}
            {!canDelete && <LockedGem className="text-accent-11" />}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <InstallPieceDialog
        key={piece.name}
        scope={PieceScope.PLATFORM}
        pieceName={piece.name}
        currentVersion={piece.version}
        currentPackageType={piece.packageType}
        open={installOpen}
        onOpenChange={setInstallOpen}
        onInstallPiece={onInstalled}
      />
      {canDelete && !isNil(piece.id) && (
        <DeleteCustomPieceDialog
          key={piece.name}
          piece={piece}
          pieceId={piece.id}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          onDeleted={onDeleted}
        />
      )}
    </>
  );
}
