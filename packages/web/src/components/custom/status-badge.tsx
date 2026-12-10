import React from 'react';

import { Status, statusColors } from '@/lib/status-colors';
import { cn } from '@/lib/utils';

const StatusBadge = React.memo(
  ({ status, icon, text }: StatusBadgeProps) => {
    const colors = statusColors.of(status);
    const Icon = icon === 'auto' ? colors.icon : icon;
    return (
      <span
        data-slot="status-badge"
        className={cn(
          'inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md border px-1.5 text-xs font-medium whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3',
          colors.background,
          colors.text,
          colors.border,
        )}
      >
        {Icon && <Icon />}
        <span>{text}</span>
      </span>
    );
  },
);

StatusBadge.displayName = 'StatusBadge';
export { StatusBadge };

type StatusBadgeProps = {
  status: Status;
  /** 'auto' uses the icon of the status tone. */
  icon?: React.ElementType | 'auto';
  text: string;
};
