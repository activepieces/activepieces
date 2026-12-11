import { ChevronRight } from 'lucide-react';
import { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function HomeSection({
  title,
  action,
  hideHeader = false,
  children,
}: {
  title: string;
  action?: ReactNode;
  hideHeader?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col" aria-label={title}>
      {!hideHeader && (
        <div className="flex min-h-8 items-center justify-between gap-4 px-4 pb-2">
          <h2 className="text-base font-semibold text-gray-12">{title}</h2>
          {action}
        </div>
      )}
      <div className="border-t border-gray-6">{children}</div>
    </section>
  );
}

export function SectionLink({
  to,
  children,
}: {
  to: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-1 rounded-sm text-sm font-medium text-gray-11 hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
    >
      {children}
      <ChevronRight className="size-4" aria-hidden />
    </Link>
  );
}
