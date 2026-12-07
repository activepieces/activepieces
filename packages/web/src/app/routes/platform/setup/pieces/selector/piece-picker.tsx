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
import { VirtualizedScrollArea } from '@/components/ui/virtualized-scroll-area';
import { PieceIcon } from '@/features/pieces';

export const PiecePicker = (props: PiecePickerProps) => {
  const { pieces, footer, children, selection } = props;
  const [open, setOpen] = useState(false);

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
        <PiecePickerList
          pieces={pieces}
          selection={selection}
          onSelect={onSelect}
        />
        {footer && (
          <p className="border-t px-3 py-2 text-xs text-gray-11">{footer}</p>
        )}
      </PopoverContent>
    </Popover>
  );
};

const PiecePickerList = ({
  pieces,
  selection,
  onSelect,
}: {
  pieces: PieceMetadataModelSummary[];
  selection: PiecePickerSelection;
  onSelect: (pieceName: string) => void;
}) => {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const matches = pieces.filter(
    (piece) =>
      (selection.mode !== 'add' ||
        !selection.excludedPieceNames.includes(piece.name)) &&
      piece.displayName.toLowerCase().includes(query),
  );
  return (
    <Command shouldFilter={false}>
      <CommandInput
        placeholder={t('Search pieces')}
        value={search}
        onValueChange={setSearch}
      />
      <CommandList>
        <CommandEmpty>{t('No pieces found')}</CommandEmpty>
        {matches.length > 0 && (
          <CommandGroup>
            <div
              style={{
                height: Math.min(matches.length, VISIBLE_ROWS) * ROW_HEIGHT,
              }}
            >
              <VirtualizedScrollArea
                items={matches}
                estimateSize={() => ROW_HEIGHT}
                getItemKey={(index) => matches[index].name}
                renderItem={(piece) => (
                  <CommandItem
                    value={piece.name}
                    onSelect={() => onSelect(piece.name)}
                    className="h-full"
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
                )}
              />
            </div>
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
};

const ROW_HEIGHT = 36;
const VISIBLE_ROWS = 7;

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
