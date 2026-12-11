import { ReactNode } from 'react';

import { ViewOnlyNote } from '@/components/custom/view-only-note';
import { cn } from '@/lib/utils';

export function SettingsPageFrame({
  pageId,
  title,
  viewOnly,
  viewOnlyMessage,
  wide,
  children,
}: {
  pageId: string;
  title: string;
  viewOnly?: boolean;
  viewOnlyMessage?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby="settings-page-title"
      className={cn(
        'flex w-full flex-col gap-4 px-4 py-6 md:px-6',
        wide ? 'max-w-[1200px]' : 'max-w-[768px]',
      )}
    >
      <h2
        id="settings-page-title"
        data-setting-id={pageId}
        className="text-xl font-semibold tracking-tight text-gray-12"
      >
        {title}
      </h2>
      {viewOnly && <ViewOnlyNote message={viewOnlyMessage} />}
      {children}
    </section>
  );
}
