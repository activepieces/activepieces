import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import { t } from 'i18next';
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
import { cn } from '@/lib/utils';

import { PieceIcon } from './piece-icon';

export const PiecePicker = ({
  pieces,
  placeholder,
  getStatus,
  onSelect,
  children,
}: PiecePickerProps) => (
  <Popover>
    <PopoverTrigger asChild>{children}</PopoverTrigger>
    <PopoverContent className="w-75 p-0" align="start">
      <PiecePickerList
        pieces={pieces}
        placeholder={placeholder}
        getStatus={getStatus}
        onSelect={onSelect}
      />
    </PopoverContent>
  </Popover>
);

const PiecePickerList = ({
  pieces,
  placeholder,
  getStatus,
  onSelect,
}: Omit<PiecePickerProps, 'children'>) => {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const matches = pieces.filter((piece) =>
    piece.displayName.toLowerCase().includes(query),
  );
  return (
    <Command shouldFilter={false}>
      <CommandInput
        placeholder={placeholder}
        data-testid="piece-picker-search"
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
                renderItem={(piece) => {
                  const status = getStatus(piece.name);
                  const disabled = status?.disabled ?? false;
                  return (
                    <CommandItem
                      value={piece.name}
                      data-testid={`piece-picker-option-${piece.name}`}
                      disabled={disabled}
                      onSelect={() => onSelect(piece.name)}
                      className="h-full opacity-100"
                    >
                      <span className={cn('flex', disabled && 'opacity-40')}>
                        <PieceIcon
                          logoUrl={piece.logoUrl}
                          displayName={piece.displayName}
                          showTooltip={false}
                          size="xs"
                        />
                      </span>
                      <span
                        className={cn(
                          'grow truncate',
                          disabled && 'text-gray-11',
                        )}
                      >
                        {piece.displayName}
                      </span>
                      {status && (
                        <span className="shrink-0 text-xs text-gray-11">
                          {status.label}
                        </span>
                      )}
                    </CommandItem>
                  );
                }}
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
  placeholder: string;
  getStatus: (pieceName: string) => PiecePickerStatus | null;
  onSelect: (pieceName: string) => void;
  children: ReactNode;
};

export type PiecePickerStatus = {
  label: string;
  disabled: boolean;
};
