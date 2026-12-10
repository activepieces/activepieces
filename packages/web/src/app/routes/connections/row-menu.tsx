import { t } from 'i18next';
import { MoreHorizontal } from 'lucide-react';
import React from 'react';

import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export const RowMenuTrigger = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<typeof Button>
>((props, ref) => (
  <Button
    ref={ref}
    variant="ghost"
    size="icon-xs"
    aria-label={t('More actions')}
    {...props}
  >
    <MoreHorizontal />
  </Button>
));
RowMenuTrigger.displayName = 'RowMenuTrigger';

export function RowMenuItem({
  icon: Icon,
  children,
  onSelect,
  disabledReason,
  destructive,
}: RowMenuItemProps) {
  const disabled = Boolean(disabledReason);
  const item = (
    <DropdownMenuItem
      variant={destructive && !disabled ? 'destructive' : 'default'}
      aria-disabled={disabled || undefined}
      className={cn(disabled && 'cursor-not-allowed opacity-50')}
      // Radix focuses an item on hover; a disabled one shouldn't light up.
      onPointerMove={(event) => disabled && event.preventDefault()}
      onSelect={(event) => {
        if (disabled) {
          event.preventDefault();
          return;
        }
        onSelect();
      }}
    >
      <Icon />
      {children}
    </DropdownMenuItem>
  );
  if (!disabled) {
    return item;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{item}</TooltipTrigger>
      <TooltipContent side="left" className="max-w-60">
        {disabledReason}
      </TooltipContent>
    </Tooltip>
  );
}

export function ViewOnlyNote() {
  return (
    <p className="text-sm text-gray-11">
      {t('View only · Ask a project admin to edit')}
    </p>
  );
}

type RowMenuItemProps = {
  icon: React.ComponentType;
  children: React.ReactNode;
  onSelect: () => void;
  disabledReason?: string;
  destructive?: boolean;
};
