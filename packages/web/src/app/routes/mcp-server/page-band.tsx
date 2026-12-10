import { ReactNode } from 'react';

import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

export function PageBand({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'w-full max-w-page-band',
        DASHBOARD_CONTENT_PADDING_X,
        className,
      )}
    >
      {children}
    </div>
  );
}
