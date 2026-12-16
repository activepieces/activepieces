import type {
  Cell,
  ColumnPinningPosition,
  RowData,
} from '@tanstack/react-table';
import * as React from 'react';

import { useCellValue } from '@/components/custom/data-grid/data-grid-cell';
import { dataGridCellValues } from '@/components/custom/data-grid/lib/data-grid-cell-values';
import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type { RowHeightValue } from '@/components/custom/data-grid/lib/data-grid-types';
import { badgeVariants } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const BADGE_CLASS_NAME = cn(
  badgeVariants({ variant: 'secondary' }),
  'mt-0.5 mb-px h-4.25 px-1.5 py-0',
);

const LINE_CLAMP_CLASS_NAMES: Record<RowHeightValue, string> = {
  short: 'block truncate',
  auto: 'whitespace-pre-wrap',
};

interface DataGridCellPreviewProps<TData extends RowData> {
  cell: Cell<DataGridFeatures, TData>;
  columnIndex: number;
  width: string;
  rowHeight: RowHeightValue;
  isSelected: boolean;
  isRowHighlighted: boolean;
  readOnly: boolean;
  pinned: ColumnPinningPosition;
  pinnedOffset: string;
}

export function DataGridCellPreview<TData extends RowData>({
  cell,
  columnIndex,
  width,
  rowHeight,
  isSelected,
  isRowHighlighted,
  readOnly,
  pinned,
  pinnedOffset,
}: DataGridCellPreviewProps<TData>) {
  const value = useCellValue(cell);
  const content = getPreviewContent({
    cell,
    value,
    rowHeight,
  });
  const columnId = cell.column.id;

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
        'cursor-default border-e border-b px-2 pt-1.75 pb-2 text-start text-sm',
        {
          'bg-gray-1': !isSelected && !isRowHighlighted,
          [dataGridColumnLayout.CELL_TINTS.tinted]:
            isSelected || isRowHighlighted,
          [dataGridColumnLayout.CELL_TINTS.selected]:
            isSelected || isRowHighlighted,
        },
      )}
      style={dataGridColumnLayout.getCellLayoutStyle({
        width,
        pinned,
        pinnedOffset,
      })}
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
}): React.ReactNode {
  const meta = cell.column.columnDef.meta;
  const lineClampClassName = cn(
    'w-fit max-w-full wrap-anywhere',
    LINE_CLAMP_CLASS_NAMES[rowHeight],
  );

  switch (meta?.variant) {
    case 'select': {
      const selectedValue = dataGridCellValues.getOptionCellValue(value);
      const label =
        meta.options.find((option) => option.value === selectedValue)?.label ??
        selectedValue;

      return label ? (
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
      ) : null;
    }
    case 'datetime': {
      const dateTime = dataGridCellValues.parseDateTime(value);
      return (
        <div
          dir="auto"
          data-invalid={value && !dateTime ? '' : undefined}
          className={cn(lineClampClassName, 'data-invalid:text-danger-11')}
        >
          {dataGridCellValues.formatDateTimeForDisplay(value)}
        </div>
      );
    }
    case 'date': {
      const date = dataGridCellValues.getDateCellValue(value);
      return (
        <div
          dir="auto"
          data-invalid={
            date && !dataGridCellValues.parseLocalDate(date) ? '' : undefined
          }
          className={cn(lineClampClassName, 'data-invalid:text-danger-11')}
        >
          {dataGridCellValues.formatDateForDisplay(date)}
        </div>
      );
    }
    case 'number': {
      const number = dataGridCellValues.getNumberCellValue(value);
      return (
        <div dir="auto" className={cn(lineClampClassName, 'tabular-nums')}>
          {number === null
            ? ''
            : dataGridCellValues.formatNumberForDisplay(number)}
        </div>
      );
    }
    default:
      return (
        <div dir="auto" className={lineClampClassName}>
          {dataGridCellValues.getTextCellValue(value)}
        </div>
      );
  }
}
