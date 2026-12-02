import { Column, RowData } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';

import type { DataTableFeatures } from '.';

interface DataTableColumnHeaderProps<TData extends RowData, TValue>
  extends React.HTMLAttributes<HTMLDivElement> {
  column: Column<DataTableFeatures, TData, TValue>;
  title: string;
  icon?: LucideIcon;
  sortable?: boolean;
}

export function DataTableColumnHeader<TData extends RowData, TValue>({
  column,
  title,
  className,
  icon: Icon,
  sortable = false,
}: DataTableColumnHeaderProps<TData, TValue>) {
  if (sortable) {
    const sortDirection = column.getIsSorted();
    const SortIcon =
      sortDirection === 'desc'
        ? ArrowDown
        : sortDirection === 'asc'
        ? ArrowUp
        : ArrowUpDown;

    return (
      <Button
        variant="ghost"
        onClick={(e) => {
          e.stopPropagation();
          if (sortDirection === false) {
            column.toggleSorting(false, false);
          } else if (sortDirection === 'asc') {
            column.toggleSorting(true, false);
          } else {
            column.clearSorting();
          }
        }}
        className={`h-auto text-gray-12 p-0 has-[>svg]:px-0 hover:bg-transparent ${className}`}
      >
        {Icon && <Icon className="h-4 w-4 text-gray-12 flex-shrink-0 mr-2" />}
        {title}
        <SortIcon className="ml-2 h-4 w-4" />
      </Button>
    );
  }

  return (
    <div
      className={`flex items-center justify-start space-x-2 whitespace-nowrap ${className}`}
    >
      {Icon && <Icon className="h-4 w-4 text-gray-11 flex-shrink-0" />}
      <div className="text-xs font-normal text-gray-12">{title}</div>
    </div>
  );
}
