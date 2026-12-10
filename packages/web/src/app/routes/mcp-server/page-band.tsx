import { ReactNode } from 'react';

import { pageWidth } from '@/app/components/project-layout/page-width';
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
        pageWidth.band,
        DASHBOARD_CONTENT_PADDING_X,
        className,
      )}
    >
      {children}
    </div>
  );
}
