import type { Cell, RowData } from '@tanstack/react-table';
import * as React from 'react';

import { useCellValue } from '@/components/custom/data-grid/data-grid-cell';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type { RowHeightValue } from '@/components/custom/data-grid/lib/data-grid-types';
import {
  CELL_TINTS,
  formatDateForDisplay,
  formatDateTimeForDisplay,
  formatNumberForDisplay,
  getCellLayoutStyle,
  getDateCellValue,
  getNumberCellValue,
  getOptionCellValue,
  getTextCellValue,
  parseDateTime,
  parseLocalDate,
} from '@/components/custom/data-grid/lib/data-grid-utils';
import { badgeVariants } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const BADGE_CLASS_NAME = cn(
  badgeVariants({ variant: 'secondary' }),
  'mt-0.5 mb-px h-4.25 px-1.5 py-0',
);

const LINE_CLAMP_CLASS_NAMES: Record<RowHeightValue, string> = {
  short: 'block truncate',
  medium: 'line-clamp-2',
  tall: 'line-clamp-3',
  'extra-tall': 'line-clamp-4',
};

interface DataGridCellPreviewProps<TData extends RowData> {
  cell: Cell<DataGridFeatures, TData>;
  columnIndex: number;
  width: string;
  rowHeight: RowHeightValue;
  isSelected: boolean;
  isSearchMatch: boolean;
  isActiveSearchMatch: boolean;
  readOnly: boolean;
  grow: boolean;
}

export function DataGridCellPreview<TData extends RowData>({
  cell,
  columnIndex,
  width,
  rowHeight,
  isSelected,
  isSearchMatch,
  isActiveSearchMatch,
  readOnly,
  grow,
}: DataGridCellPreviewProps<TData>) {
  const value = useCellValue(cell);
  const { className, content } = getPreviewContent({
    cell,
    value,
    rowHeight,
  });
  const columnId = cell.column.id;
  const isTinted = isSelected || isSearchMatch || isActiveSearchMatch;

  return (
    <div
      role="gridcell"
      aria-colindex={columnIndex + 1}
      aria-selected={isSelected}
      aria-readonly={readOnly || undefined}
      data-slot="data-grid-cell"
      data-preview=""
      data-testid={`data-grid-cell-${cell.row.id}-${columnId}`}
      data-row-id={cell.row.id}
      data-column-id={columnId}
      className={cn(
        'h-full cursor-default border-e px-2 pt-1.75 pb-2 text-start text-sm',
        className,
        {
          grow,
          'bg-gray-1': !isTinted,
          [CELL_TINTS.tinted]: isTinted,
          [CELL_TINTS.selected]: isSelected,
          [CELL_TINTS.activeSearchMatch]: isActiveSearchMatch && !isSelected,
          [CELL_TINTS.searchMatch]:
            isSearchMatch && !isActiveSearchMatch && !isSelected,
        },
      )}
      style={getCellLayoutStyle({ width })}
    >
      {content}
    </div>
  );
}

function getPreviewContent<TData extends RowData>({
  cell,
  value,
  rowHeight,
}: Pick<DataGridCellPreviewProps<TData>, 'cell' | 'rowHeight'> & {
  value: unknown;
}): {
  className?: string;
  content: React.ReactNode;
} {
  const meta = cell.column.columnDef.meta;
  const lineClampClassName = cn(
    'w-fit max-w-full wrap-anywhere',
    LINE_CLAMP_CLASS_NAMES[rowHeight],
  );

  switch (meta?.variant) {
    case 'select': {
      const selectedValue = getOptionCellValue(value);
      const label =
        meta.options.find((option) => option.value === selectedValue)?.label ??
        selectedValue;

      return {
        content: label ? (
          <span
            dir="auto"
            className={cn(
              BADGE_CLASS_NAME,
              'h-auto whitespace-pre-wrap',
              lineClampClassName,
            )}
          >
            {label}
          </span>
        ) : null,
      };
    }
    case 'datetime': {
      const dateTime = parseDateTime(value);
      return {
        content: (
          <div
            dir="auto"
            data-invalid={value && !dateTime ? '' : undefined}
            className={cn(lineClampClassName, 'data-invalid:text-danger-11')}
          >
            {formatDateTimeForDisplay(value)}
          </div>
        ),
      };
    }
    case 'date': {
      const date = getDateCellValue(value);
      return {
        content: (
          <div
            dir="auto"
            data-invalid={date && !parseLocalDate(date) ? '' : undefined}
            className={cn(lineClampClassName, 'data-invalid:text-danger-11')}
          >
            {formatDateForDisplay(date)}
          </div>
        ),
      };
    }
    case 'number': {
      const number = getNumberCellValue(value);
      return {
        content: (
          <div dir="auto" className={cn(lineClampClassName, 'tabular-nums')}>
            {number === null ? '' : formatNumberForDisplay(number, meta.format)}
          </div>
        ),
      };
    }
    default:
      return {
        content: (
          <div dir="auto" className={lineClampClassName}>
            {getTextCellValue(value)}
          </div>
        ),
      };
  }
}
