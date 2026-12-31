import { EllipsisIcon } from 'lucide-react';
import { ComponentProps, ReactNode, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import { PIECE_SELECTOR_NAME_MAX_LENGTH } from './piece-selector-types';

export const PieceSelectorNameMenu = ({
  name,
  label,
  nameLabel,
  onRename,
  defaultOpen = false,
  leading,
  children,
}: PieceSelectorNameMenuProps) => {
  const [open, setOpen] = useState(defaultOpen);
  const [value, setValue] = useState(name);
  const escaped = useRef(false);

  const onOpenChange = (next: boolean) => {
    if (next) {
      setValue(name);
      escaped.current = false;
    } else if (!escaped.current && value !== name) {
      onRename(value);
    }
    setOpen(next);
  };
  const close = () => onOpenChange(false);

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={label}
              className="size-6 shrink-0 rounded-md text-gray-9 transition-colors duration-(--dur-micro) ease-(--ease-ap-out) hover:bg-gray-4 hover:text-gray-11 data-[state=open]:bg-gray-5 data-[state=open]:text-gray-11"
            >
              <EllipsisIcon />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <PopoverContent
        align="start"
        className="flex w-64 flex-col gap-1.5 rounded-xl p-1.5"
        onEscapeKeyDown={() => {
          escaped.current = true;
        }}
      >
        <div className="flex items-center gap-1.5">
          {leading}
          <Input
            autoFocus
            value={value}
            maxLength={PIECE_SELECTOR_NAME_MAX_LENGTH}
            aria-label={nameLabel}
            data-testid="piece-selector-name-input"
            onChange={(event) => setValue(event.target.value)}
            onFocus={(event) => event.target.select()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                close();
              }
            }}
          />
        </div>
        <div className="flex flex-col border-t pt-1.5">{children(close)}</div>
      </PopoverContent>
    </Popover>
  );
};

export const PieceSelectorMenuItem = ({
  danger = false,
  className,
  ...props
}: ComponentProps<'button'> & { danger?: boolean }) => (
  <button
    type="button"
    className={cn(
      'flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm text-gray-12 transition-colors duration-(--dur-micro) ease-(--ease-ap-out) hover:bg-gray-4 focus-visible:bg-gray-4 focus-visible:outline-none [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-gray-11',
      danger && 'text-danger-11 [&_svg]:text-danger-11',
      className,
    )}
    {...props}
  />
);

type PieceSelectorNameMenuProps = {
  name: string;
  label: string;
  nameLabel: string;
  onRename: (name: string) => void;
  defaultOpen?: boolean;
  leading?: ReactNode;
  children: (close: () => void) => ReactNode;
};
