import { PieceSet } from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowUpRight, Check, ChevronDown } from 'lucide-react';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export function PieceSetSelect({
  value,
  pieceSets,
  onChange,
}: {
  value: string | null;
  pieceSets: PieceSet[];
  onChange: (pieceSetId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = pieceSets.find((pieceSet) => pieceSet.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SelectTrigger title={selected?.name}>
          {selected?.name ?? '-'}
        </SelectTrigger>
      </PopoverTrigger>
      <PopoverContent
        className="w-(--radix-popover-trigger-width) min-w-72 p-1"
        align="start"
        collisionPadding={16}
      >
        <Command>
          <CommandInput placeholder={t('Find a piece set')} />
          <CommandList className="max-h-72 overflow-y-auto">
            <CommandEmpty>{t('No piece sets found')}</CommandEmpty>
            <CommandGroup>
              {pieceSets.map((pieceSet) => (
                <CommandItem
                  key={pieceSet.id}
                  value={`${pieceSet.name} ${pieceSet.id}`}
                  onSelect={() => {
                    setOpen(false);
                    onChange(pieceSet.id);
                  }}
                  className="gap-2 py-2"
                >
                  <span className="flex-1 truncate">{pieceSet.name}</span>
                  {pieceSet.isDefault && (
                    <Badge variant="secondary">{t('Default')}</Badge>
                  )}
                  <Check
                    className={cn(
                      'size-4 shrink-0',
                      pieceSet.id === value ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
        <Link
          to="/platform/pieces/piece-sets"
          target="_blank"
          className="flex items-center gap-1 border-t px-3 py-2 text-xs text-gray-11 hover:text-gray-12"
        >
          {t('Manage piece sets')}
          <ArrowUpRight className="size-3" />
        </Link>
      </PopoverContent>
    </Popover>
  );
}

export function SelectTrigger({
  children,
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      variant="outline"
      className="w-full justify-between gap-3 font-normal"
      {...props}
    >
      <span className="min-w-0 truncate text-left">{children}</span>
      <ChevronDown className="size-4 shrink-0 text-gray-10" />
    </Button>
  );
}
