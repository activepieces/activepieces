import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import { t } from 'i18next';
import { CheckIcon } from 'lucide-react';
import { ReactNode, useState } from 'react';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { PieceIcon } from '@/features/pieces';

export const PiecePicker = (props: PiecePickerProps) => {
  const { pieces, footer, children, selection } = props;
  const [open, setOpen] = useState(false);
  const listedPieces =
    selection.mode === 'add'
      ? pieces.filter(
          (piece) => !selection.excludedPieceNames.includes(piece.name),
        )
      : pieces;

  const onSelect = (pieceName: string) => {
    if (selection.mode === 'add') {
      selection.onAdd(pieceName);
      setOpen(false);
      return;
    }
    selection.onToggle(pieceName);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start">
        <Command>
          <CommandInput placeholder={t('Search pieces')} />
          <CommandList>
            <CommandEmpty>{t('No pieces found')}</CommandEmpty>
            <CommandGroup>
              {listedPieces.map((piece) => (
                <CommandItem
                  key={piece.name}
                  value={piece.displayName}
                  onSelect={() => onSelect(piece.name)}
                  className="flex items-center gap-2"
                >
                  <PieceIcon
                    logoUrl={piece.logoUrl}
                    displayName={piece.displayName}
                    showTooltip={false}
                    size="xs"
                  />
                  <span className="grow truncate">{piece.displayName}</span>
                  {selection.mode === 'toggle' &&
                    selection.selectedPieceNames.includes(piece.name) && (
                      <CheckIcon className="size-4 text-accent-11" />
                    )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
        {footer && (
          <p className="border-t px-3 py-2 text-xs text-gray-11">{footer}</p>
        )}
      </PopoverContent>
    </Popover>
  );
};

type PiecePickerProps = {
  pieces: PieceMetadataModelSummary[];
  footer?: string;
  children: ReactNode;
  selection: PiecePickerSelection;
};

type PiecePickerSelection =
  | {
      mode: 'add';
      excludedPieceNames: string[];
      onAdd: (pieceName: string) => void;
    }
  | {
      mode: 'toggle';
      selectedPieceNames: string[];
      onToggle: (pieceName: string) => void;
    };
