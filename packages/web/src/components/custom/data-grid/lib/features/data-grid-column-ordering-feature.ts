import { assignPrototypeAPIs, type TableFeature } from '@tanstack/react-table';

import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type {
  ColumnDef_DataGridColumnOrdering,
  DataGridColumnInstance,
} from '@/components/custom/data-grid/lib/features/data-grid-feature-types';

const dataGridColumnOrderingFeature: TableFeature = {
  assignColumnPrototype: (prototype, table) => {
    assignPrototypeAPIs('dataGridColumnOrderingFeature', prototype, table, {
      column_getCanOrder: {
        fn: (column: { columnDef: ColumnDef_DataGridColumnOrdering }) =>
          column.columnDef.enableOrdering !== false,
      },
      column_move: {
        fn: moveColumn,
      },
    });
  },
};

function getMoveTarget(column: DataGridColumnInstance, step: number) {
  if (!column.getCanOrder()) return null;
  const position = column.getIsPinned() || 'center';
  const target =
    column.table.getPinnedVisibleLeafColumns(position)[
      column.getIndex(position) + step
    ];
  return target?.getCanOrder() ? target : null;
}

function moveColumn(column: DataGridColumnInstance, step: number) {
  const target = getMoveTarget(column, step);
  if (!target) return;
  const { table } = column;
  const position = column.getIsPinned();

  if (position) {
    table.setColumnPinning((prev) => ({
      ...prev,
      [position]: dataGridColumnLayout.swapItems(
        prev[position] ?? [],
        column.id,
        target.id,
      ),
    }));
    return;
  }

  const leafColumnIds = table.getAllLeafColumns().map(({ id }) => id);
  table.setColumnOrder((prev) =>
    dataGridColumnLayout.swapItems(
      [
        ...prev.filter((id) => leafColumnIds.includes(id)),
        ...leafColumnIds.filter((id) => !prev.includes(id)),
      ],
      column.id,
      target.id,
    ),
  );
}

export { dataGridColumnOrderingFeature };
