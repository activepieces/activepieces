import {
  cellSelectionFeature,
  columnOrderingFeature,
  columnPinningFeature,
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  metaHelper,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
} from '@tanstack/react-table';

import { dataGridRowModels } from '@/components/custom/data-grid/lib/data-grid-row-models';
import type { DataGridColumnMeta } from '@/components/custom/data-grid/lib/data-grid-types';
import { dataGridCellEditingFeature } from '@/components/custom/data-grid/lib/features/data-grid-cell-editing-feature';
import { dataGridClipboardFeature } from '@/components/custom/data-grid/lib/features/data-grid-clipboard-feature';
import { dataGridColumnOrderingFeature } from '@/components/custom/data-grid/lib/features/data-grid-column-ordering-feature';
import { dataGridDataFeature } from '@/components/custom/data-grid/lib/features/data-grid-data-feature';
import type {} from '@/components/custom/data-grid/lib/features/data-grid-feature-types';
import { dataGridNavigationFeature } from '@/components/custom/data-grid/lib/features/data-grid-navigation-feature';
import { dataGridRowHeightFeature } from '@/components/custom/data-grid/lib/features/data-grid-row-height-feature';
import { dataGridSelectionFeature } from '@/components/custom/data-grid/lib/features/data-grid-selection-feature';

export const dataGridFeatures = tableFeatures({
  cellSelectionFeature,
  columnOrderingFeature,
  columnPinningFeature,
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  rowSelectionFeature,
  rowSortingFeature,
  dataGridRowHeightFeature,
  dataGridCellEditingFeature,
  dataGridColumnOrderingFeature,
  dataGridDataFeature,
  dataGridNavigationFeature,
  dataGridClipboardFeature,
  dataGridSelectionFeature,
  coreRowModel: dataGridRowModels.createDataGridCoreRowModel(),
  columnMeta: metaHelper<DataGridColumnMeta>(),
});

export type DataGridFeatures = typeof dataGridFeatures;
