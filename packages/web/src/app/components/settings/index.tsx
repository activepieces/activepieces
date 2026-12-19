import { t } from 'i18next';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { cn } from '@/lib/utils';

export function SettingsPage({
  width = 'list',
  children,
  footer,
}: SettingsPageProps) {
  return (
    <div
      data-slot="admin-page"
      className="flex w-full flex-1 flex-col bg-panel text-gray-12"
    >
      <div
        className={cn(
          'mx-auto flex w-full flex-1 flex-col gap-6 px-10 pt-8 pb-10',
          width === 'form' ? 'max-w-[800px]' : 'max-w-[1360px]'
        )}
      >
        {children}
      </div>
      {footer}
    </div>
  );
}

export function SettingsPageHeader({
  title,
  description,
  back,
  badge,
  actions,
}: SettingsPageHeaderProps) {
  return (
    <header className="flex shrink-0 flex-col">
      {back && (
        <Link
          to={back.to}
          className="mb-[9px] inline-flex w-fit items-center gap-1 text-[13px] leading-[18px] text-gray-11 hover:text-gray-12"
        >
          <ArrowLeft className="size-3.5" />
          {back.label}
        </Link>
      )}
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-[7px]">
          <div className="flex min-h-7 min-w-0 items-center gap-2">
            <h1 className="truncate text-[20px] leading-7 font-semibold tracking-[-0.01em] text-gray-12">
              {title}
            </h1>
            {badge}
          </div>
          {description && (
            <p className="text-sm leading-5 text-gray-11">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        )}
      </div>
    </header>
  );
}

export function SettingsBadge({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'accent';
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center rounded-md border px-1.5 text-xs leading-4 font-medium',
        tone === 'neutral' && 'border-gray-6 bg-gray-2 text-gray-11',
        tone === 'accent' && 'border-accent-6 bg-accent-3 text-accent-11'
      )}
    >
      {children}
    </span>
  );
}

export function SettingsStatus({
  tone,
  children,
}: {
  tone: 'success' | 'warning' | 'neutral';
  children: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-gray-12">
      <span
        className={cn(
          'size-2 shrink-0 rounded-full',
          tone === 'success' && 'bg-success-9',
          tone === 'warning' && 'bg-warning-9',
          tone === 'neutral' && 'bg-gray-9'
        )}
      />
      {children}
    </span>
  );
}

export function SettingsToolbar({ children }: { children: ReactNode }) {
  return <div className="flex h-8 shrink-0 items-center gap-2">{children}</div>;
}

export function SettingsSearch({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="flex h-8 w-60 shrink-0 items-center gap-2 rounded-lg border border-gray-6 bg-panel px-2.5 focus-within:border-gray-7">
      <Search className="size-4 shrink-0 text-gray-9" />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-full min-w-0 flex-1 bg-transparent text-sm text-gray-12 outline-none placeholder:text-gray-9"
      />
      <kbd className="text-xs text-gray-9">/</kbd>
    </label>
  );
}

export function SettingsFilterChip({
  label,
  value,
  onClear,
  ...props
}: {
  label: string;
  value?: string;
  onClear?: () => void;
} & React.ComponentProps<'button'>) {
  const applied = value !== undefined && value !== '';
  return (
    <span
      className={cn(
        'inline-flex h-8 shrink-0 items-center rounded-lg border text-[13px] leading-[18px]',
        applied
          ? 'border-gray-6 bg-gray-2 text-gray-12'
          : 'border-dashed border-gray-6 text-gray-11 hover:bg-gray-3'
      )}
    >
      <button
        type="button"
        className="inline-flex h-full items-center gap-1.5 pl-2.5 pr-2.5 outline-none"
        {...props}
      >
        {!applied && <Plus className="size-3.5" />}
        <span className={cn(applied && 'text-gray-11')}>{label}</span>
        {applied && <span className="font-medium">{value}</span>}
      </button>
      {applied && onClear && (
        <button
          type="button"
          aria-label={t('Clear filter')}
          onClick={onClear}
          className="-ml-1 inline-flex h-full items-center pr-2.5 text-gray-9 hover:text-gray-12"
        >
          <X className="size-3.5" />
        </button>
      )}
    </span>
  );
}

export function SettingsTable<T>({
  columns,
  rows,
  getRowId,
  onRowClick,
  rowAction,
  footer,
  empty,
}: SettingsTableProps<T>) {
  return (
    <div className="overflow-hidden rounded-[10px] border border-gray-6 bg-panel">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          {columns.map((column) => (
            <col key={column.id} style={{ width: column.width }} />
          ))}
          {rowAction && <col style={{ width: 56 }} />}
        </colgroup>
        <thead>
          <tr className="h-9 border-b border-gray-5 bg-gray-2">
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                className={cn(
                  'px-4 text-xs leading-4 font-medium text-gray-11',
                  column.align === 'right' ? 'text-right' : 'text-left'
                )}
              >
                {column.header}
              </th>
            ))}
            {rowAction && <th aria-label={t('Actions')} />}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td
                colSpan={columns.length + (rowAction ? 1 : 0)}
                className="h-60 text-center text-sm text-gray-11"
              >
                {empty}
              </td>
            </tr>
          )}
          {rows.map((row) => (
            <tr
              key={getRowId(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                'group/row h-12 border-b border-gray-5 hover:bg-gray-3',
                onRowClick && 'cursor-pointer'
              )}
            >
              {columns.map((column) => (
                <td
                  key={column.id}
                  className={cn(
                    'truncate px-4 text-sm leading-5 text-gray-12',
                    column.align === 'right' && 'text-right tabular-nums'
                  )}
                >
                  {column.cell(row)}
                </td>
              ))}
              {rowAction && (
                <td
                  className="pr-3 text-right"
                  onClick={(event) => event.stopPropagation()}
                >
                  {rowAction(row)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {footer && <SettingsTableFooter {...footer} />}
    </div>
  );
}

function SettingsTableFooter({
  from,
  to,
  total,
  onPrevious,
  onNext,
}: SettingsTableFooterProps) {
  const button =
    'inline-flex size-7 items-center justify-center rounded-md text-gray-12 hover:bg-gray-3 disabled:text-gray-9 disabled:hover:bg-transparent';
  return (
    <div className="-mt-px flex h-11 items-center justify-between border-t border-gray-5 pr-3 pl-4">
      <span className="text-[13px] leading-[18px] text-gray-11 tabular-nums">
        {total === 0 ? t('No results') : `${from}–${to} ${t('of')} ${total}`}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className={button}
          aria-label={t('Previous page')}
          disabled={!onPrevious}
          onClick={onPrevious}
        >
          <ChevronLeft className="size-4" />
        </button>
        <button
          type="button"
          className={button}
          aria-label={t('Next page')}
          disabled={!onNext}
          onClick={onNext}
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function SettingsSection({
  title,
  description,
  danger = false,
  children,
}: {
  title: string;
  description?: string;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2
          className={cn(
            'text-[15px] leading-[22px] font-semibold',
            danger ? 'text-danger-11' : 'text-gray-12'
          )}
        >
          {title}
        </h2>
        {description && (
          <p className="text-[13px] leading-[18px] text-gray-11">
            {description}
          </p>
        )}
      </div>
      <div
        className={cn(
          'flex flex-col overflow-hidden rounded-[10px] border bg-panel [&>*+*]:border-t [&>*+*]:border-gray-5',
          danger ? 'border-danger-6' : 'border-gray-6'
        )}
      >
        {children}
      </div>
    </section>
  );
}

export function SettingsRow({
  label,
  description,
  htmlFor,
  children,
}: {
  label: string;
  description?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-16 items-center justify-between gap-6 px-5 py-4">
      <div className="flex min-w-0 max-w-[480px] flex-col gap-0.5">
        <label
          htmlFor={htmlFor}
          className="text-sm leading-5 font-medium text-gray-12"
        >
          {label}
        </label>
        {description && (
          <p className="text-[13px] leading-[18px] text-gray-11">
            {description}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center">{children}</div>
    </div>
  );
}

export const settingsInputClass =
  'h-8 w-60 rounded-lg border border-gray-7 bg-panel px-3 text-sm text-gray-12 shadow-none outline-none placeholder:text-gray-9 focus-visible:border-accent-9 focus-visible:ring-2 focus-visible:ring-accent-9/20 disabled:opacity-50';

export type SettingsColumn<T> = {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: 'left' | 'right';
  width?: number | string;
};

type SettingsTableFooterProps = {
  from: number;
  to: number;
  total: number;
  onPrevious?: () => void;
  onNext?: () => void;
};

type SettingsTableProps<T> = {
  columns: SettingsColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowAction?: (row: T) => ReactNode;
  footer?: SettingsTableFooterProps;
  empty?: ReactNode;
};

type SettingsPageProps = {
  width?: 'form' | 'list';
  children: ReactNode;
  footer?: ReactNode;
};

type SettingsPageHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  back?: { label: string; to: string };
  badge?: ReactNode;
  actions?: ReactNode;
};
