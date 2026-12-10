import { ReactNode } from 'react';

export function HomeSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col" aria-label={title}>
      <div className="flex min-h-8 items-center justify-between gap-4 px-4 pb-2">
        <h2 className="text-base font-semibold text-gray-12">{title}</h2>
        {action}
      </div>
      <div className="border-t border-gray-6">{children}</div>
    </section>
  );
}
