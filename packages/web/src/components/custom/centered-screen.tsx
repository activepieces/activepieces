import { LucideIcon } from 'lucide-react';
import { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export function CenteredScreen({
  children,
  label,
  className,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <main className="flex min-h-dvh w-full items-center justify-center bg-gray-2 px-4 py-12 max-sm:px-2 max-sm:py-8">
      <section
        aria-label={label}
        className={cn(
          'flex w-full max-w-[400px] flex-col rounded-xl border border-gray-6 bg-panel p-8 max-sm:p-6',
          className,
        )}
      >
        {children}
      </section>
    </main>
  );
}

export function SystemScreen({
  icon: Icon,
  title,
  description,
  actions,
  logo,
  children,
  testId,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  actions?: ReactNode;
  logo?: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <CenteredScreen>
      {logo && <div className="mb-8">{logo}</div>}
      <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-gray-3 text-gray-11">
        <Icon className="size-5" aria-hidden />
      </div>
      <h1
        className="text-xl font-semibold tracking-[-0.01em] text-gray-12 text-balance"
        data-testid={testId}
      >
        {title}
      </h1>
      <p className="mt-2 text-sm text-gray-11 text-pretty">{description}</p>
      {actions && (
        <div className="mt-6 flex flex-wrap items-center gap-2">{actions}</div>
      )}
      {children}
    </CenteredScreen>
  );
}
