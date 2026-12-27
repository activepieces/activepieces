import { isNil } from '@activepieces/core-utils';
import { AppConnectionWithoutSensitiveData } from '@activepieces/shared';
import { t } from 'i18next';
import { ReactNode, useState } from 'react';

import { CreateOrEditConnectionDialogContent } from '@/app/connections/create-edit-connection-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { SkeletonList } from '@/components/ui/skeleton';
import { oauthAppsQueries } from '@/features/connections';
import { PieceSelect, piecesHooks } from '@/features/pieces';
import { AdminControl } from '@/lib/admin-control';

export function AddGlobalConnectionDialog({
  children,
  onConnectionCreated,
}: AddGlobalConnectionDialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent
        onInteractOutside={(event) => event.preventDefault()}
        className="max-h-[80vh] min-w-[460px] max-w-[460px] overflow-y-auto px-0 lg:min-w-[560px] lg:max-w-[560px]"
      >
        {open && (
          <AddGlobalConnectionBody
            onDone={(connection) => {
              setOpen(false);
              if (connection) {
                onConnectionCreated(connection);
              }
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddGlobalConnectionBody({
  onDone,
}: {
  onDone: (connection?: AppConnectionWithoutSensitiveData) => void;
}) {
  const { pieces, isLoading } = piecesHooks.usePieces({});
  const { data: piecesOAuth2AppsMap, isPending: loadingOAuth2Apps } =
    oauthAppsQueries.usePiecesOAuth2AppsMap();
  const [pieceName, setPieceName] = useState<string | null>(null);
  const connectablePieces = (pieces ?? []).filter(
    (piece) => !isNil(piece.auth),
  );
  const piece = connectablePieces.find(
    (candidate) => candidate.name === pieceName,
  );
  const pieceField = (
    <div className="flex flex-col gap-2">
      <Label htmlFor="global-connection-piece">{t('Piece')}</Label>
      <PieceSelect
        id="global-connection-piece"
        pieces={connectablePieces}
        value={pieceName}
        loading={isLoading}
        onChange={setPieceName}
        controlId={AdminControl.CONNECTIONS_PIECE_OPEN}
      />
    </div>
  );

  if (isNil(piece) || loadingOAuth2Apps) {
    return (
      <>
        <DialogHeader className="mb-0 px-5">
          <DialogTitle>{t('Add a global connection')}</DialogTitle>
        </DialogHeader>
        <div className="px-6 py-2">
          {isNil(piece) ? (
            pieceField
          ) : (
            <SkeletonList numberOfItems={4} className="mt-2 h-7" />
          )}
        </div>
        <DialogFooter className="mt-0 px-5">
          <DialogClose asChild>
            <Button variant="outline" type="button">
              {t('Cancel')}
            </Button>
          </DialogClose>
          <Button type="button" disabled>
            {t('Connect')}
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <CreateOrEditConnectionDialogContent
      key={piece.name}
      piece={piece}
      piecesOAuth2AppsMap={piecesOAuth2AppsMap ?? {}}
      reconnectConnection={null}
      isGlobalConnection={true}
      setOpen={(nextOpen, connection) => {
        if (!nextOpen) {
          onDone(connection);
        }
      }}
      pieceField={pieceField}
    />
  );
}

type AddGlobalConnectionDialogProps = {
  children: ReactNode;
  onConnectionCreated: (connection: AppConnectionWithoutSensitiveData) => void;
};
