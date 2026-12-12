import { ChevronRight, Plus } from 'lucide-react';
import { ButtonHTMLAttributes, forwardRef, ReactNode } from 'react';

import { cn } from '@/lib/utils';

export function PiecePageRow({
  title,
  meta,
  children,
  action,
  onClick,
  className,
}: {
  title: ReactNode;
  meta?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  const text = (
    <>
      <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-gray-12">
        {title}
      </div>
      {meta && <div className="truncate text-xs text-gray-11">{meta}</div>}
    </>
  );
  const trailing = (
    <>
      {(children || action) && (
        <div className="flex shrink-0 items-center gap-4 text-sm text-gray-11">
          {children}
          {action && <div className="relative z-10">{action}</div>}
        </div>
      )}
      {onClick && <ChevronRight className="size-4 shrink-0 text-gray-9" />}
    </>
  );
  const content = (
    <>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">{text}</div>
      {trailing}
    </>
  );
  const rowClass = cn(
    'flex w-full items-center gap-4 px-5 py-3 text-left',
    className,
  );
  if (onClick && action) {
    return (
      <div
        className={cn(
          rowClass,
          'relative hover:bg-gray-3/50 has-[>button:focus-visible]:bg-gray-3/50',
        )}
      >
        <button
          type="button"
          onClick={onClick}
          className="flex min-w-0 flex-1 flex-col gap-0.5 text-left outline-none after:absolute after:inset-0"
        >
          {text}
        </button>
        {trailing}
      </div>
    );
  }
  if (!onClick) {
    return <div className={rowClass}>{content}</div>;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(rowClass, 'hover:bg-gray-3/50 focus-visible:bg-gray-3/50')}
    >
      {content}
    </button>
  );
}

export function PiecePageFactRow({
  label,
  value,
  onClick,
}: {
  label: ReactNode;
  value: ReactNode;
  onClick?: () => void;
}) {
  const content = (
    <>
      <span className="w-52 shrink-0 text-sm font-medium text-gray-12">
        {label}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm text-gray-11">
        {value}
      </span>
      {onClick && <ChevronRight className="size-4 shrink-0 text-gray-9" />}
    </>
  );
  const rowClass = 'flex w-full items-center gap-4 px-5 py-4 text-left';
  if (!onClick) {
    return <div className={rowClass}>{content}</div>;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(rowClass, 'hover:bg-gray-3/50 focus-visible:bg-gray-3/50')}
    >
      {content}
    </button>
  );
}

export const PiecePageAddRow = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { label: ReactNode }
>(({ label, className, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    {...props}
    className={cn(
      'flex w-full items-center gap-2 bg-gray-3/50 px-5 py-3 text-left text-sm font-medium text-accent-11 hover:bg-gray-4 disabled:pointer-events-none disabled:opacity-50',
      className,
    )}
  >
    <Plus className="size-4" />
    {label}
  </button>
));
PiecePageAddRow.displayName = 'PiecePageAddRow';
