import { ReactNode, useId } from 'react';

import { cn } from '@/lib/utils';

export function AccountSection({
  title,
  children,
  testId,
}: {
  title: string;
  children: ReactNode;
  testId?: string;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-base font-semibold text-gray-12">
        {title}
      </h2>
      <div
        data-testid={testId}
        className="flex flex-col divide-y divide-gray-6 border-y border-gray-6"
      >
        {children}
      </div>
    </section>
  );
}

export function AccountRow({
  label,
  labelId,
  value,
  description,
  media,
  action,
  className,
}: {
  label: ReactNode;
  labelId?: string;
  value?: ReactNode;
  description?: ReactNode;
  media?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-3 py-4',
        className,
      )}
    >
      {media && <div className="shrink-0">{media}</div>}
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
        <span id={labelId} className="text-sm font-medium text-gray-12">
          {label}
        </span>
        {value && (
          <div className="min-w-0 text-sm text-gray-11">{value}</div>
        )}
        {description && (
          <div className="text-sm text-gray-11 text-pretty">{description}</div>
        )}
      </div>
      {action && (
        <div className="flex max-w-full shrink-0 items-center gap-2">
          {action}
        </div>
      )}
    </div>
  );
}
