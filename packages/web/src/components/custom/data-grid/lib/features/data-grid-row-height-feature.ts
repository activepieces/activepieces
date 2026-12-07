import { assignTableAPIs, type TableFeature } from '@tanstack/react-table';

import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type { RowHeightValue } from '@/components/custom/data-grid/lib/data-grid-types';
import { dataGridFeatureUtils } from '@/components/custom/data-grid/lib/features/data-grid-feature-utils';

const DEFAULT_ROW_HEIGHT: RowHeightValue = 'short';

const dataGridRowHeightFeature: TableFeature = {
  getInitialState: (initialState) => ({
    rowHeight: DEFAULT_ROW_HEIGHT,
    ...initialState,
  }),
  constructTableAPIs: (table) => {
    const instance = dataGridFeatureUtils.asDataGrid(table);

    assignTableAPIs('dataGridRowHeightFeature', table, {
      table_getRowHeight: {
        fn: () => instance.atoms.rowHeight.get(),
      },
      table_getRowSize: {
        fn: () =>
          dataGridColumnLayout.getRowHeightValue(
            instance.atoms.rowHeight.get(),
          ),
      },
    });
  },
};

export { dataGridRowHeightFeature };
