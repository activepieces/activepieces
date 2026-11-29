import { isNil } from '@activepieces/core-utils';
import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import { AppConnectionWithoutSensitiveData } from '@activepieces/shared';
import { t } from 'i18next';
import { Check, ChevronDown } from 'lucide-react';
import { ReactNode, useState } from 'react';

import { CreateOrEditConnectionDialogContent } from '@/app/connections/create-edit-connection-dialog';
import { LogoPlate } from '@/components/custom/logo-plate';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { SkeletonList } from '@/components/ui/skeleton';
import { oauthAppsQueries } from '@/features/connections';
import { piecesHooks } from '@/features/pieces';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { cn } from '@/lib/utils';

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
  const { platform } = platformHooks.useCurrentPlatform();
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
    <PieceField
      pieces={connectablePieces}
      loading={isLoading}
      value={piece}
      onChange={setPieceName}
    />
  );

  if (isNil(piece) || loadingOAuth2Apps) {
    return (
      <>
        <DialogHeader className="mb-0 px-5">
          <DialogTitle>{t('Add a global connection')}</DialogTitle>
          <DialogDescription>
            {t('Projects you pick never see the password.')}
          </DialogDescription>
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
      globalCreate={{
        pieceField,
        showExternalId: platform.plan.embeddingEnabled,
      }}
    />
  );
}

function PieceField({
  pieces,
  loading,
  value,
  onChange,
}: {
  pieces: PieceMetadataModelSummary[];
  loading: boolean;
  value: PieceMetadataModelSummary | undefined;
  onChange: (pieceName: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="global-connection-piece">{t('Piece')}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id="global-connection-piece"
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between font-normal"
            loading={loading}
            {...adminControl(AdminControl.CONNECTIONS_PIECE_OPEN)}
          >
            {value ? (
              <span className="flex min-w-0 items-center gap-2">
                <LogoPlate src={value.logoUrl} alt="" size="xxs" />
                <span className="truncate">{value.displayName}</span>
              </span>
            ) : (
              <span className="text-gray-11">{t('Pick a piece')}</span>
            )}
            <ChevronDown className="size-4 shrink-0 text-gray-11" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-(--radix-popover-trigger-width) p-0"
        >
          <Command>
            <CommandInput placeholder={t('Search pieces')} />
            <CommandList>
              <CommandEmpty>{t('No pieces found')}</CommandEmpty>
              <CommandGroup>
                {pieces.map((piece) => (
                  <CommandItem
                    key={piece.name}
                    value={piece.displayName}
                    data-testid="new-connection-piece"
                    onSelect={() => {
                      onChange(piece.name);
                      setOpen(false);
                    }}
                  >
                    <LogoPlate src={piece.logoUrl} alt="" size="xxs" />
                    <span className="truncate">{piece.displayName}</span>
                    <Check
                      className={cn(
                        'ml-auto size-4',
                        value?.name === piece.name
                          ? 'opacity-100'
                          : 'opacity-0',
                      )}
                    />
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

type AddGlobalConnectionDialogProps = {
  children: ReactNode;
  onConnectionCreated: (connection: AppConnectionWithoutSensitiveData) => void;
};
