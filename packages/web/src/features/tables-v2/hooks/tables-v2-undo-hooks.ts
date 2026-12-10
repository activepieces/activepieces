import { isNil, TableV2FieldResponse } from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';

import { dataGridScreenReaderA11y } from '@/components/custom/data-grid/lib/data-grid-screen-reader-a11y';
import { DataGridInstance } from '@/components/custom/data-grid/lib/features/data-grid-feature-types';
import { HistoryDirection } from '@/components/custom/data-grid/lib/features/data-grid-history-entries';

import { HistoryEntryKind } from '../lib/table-v2-history';
import { tablesV2QueryKeys } from '../lib/tables-v2-query-keys';

import { tablesV2FieldHooks } from './tables-v2-field-hooks';
import { tablesV2UiHooks } from './tables-v2-ui-hooks';

export const tablesV2UndoHooks = {
  useUndoRedo: () => {
    const queryClient = useQueryClient();
    const tableViewStore = tablesV2UiHooks.useTableViewStore();
    const tableExternalId = tablesV2UiHooks.useTableExternalId();
    const { mutate: updateField } =
      tablesV2FieldHooks.useUpdateFieldWithoutHistoryEntry();
    const { mutate: deleteField } =
      tablesV2FieldHooks.useDeleteFieldWithoutHistoryEntry();
    const { mutate: restoreField } =
      tablesV2FieldHooks.useRestoreFieldWithoutHistoryEntry();
    const { mutate: moveField } =
      tablesV2FieldHooks.useMoveFieldWithoutHistoryEntry();

    function findCurrentField(field: TableV2FieldResponse) {
      return (
        queryClient
          .getQueryData<TableV2FieldResponse[]>(
            tablesV2QueryKeys.fields({ tableExternalId }),
          )
          ?.find((candidate) => candidate.id === field.id) ?? field
      );
    }

    function replayHistoryEntry({
      direction,
      table,
    }: {
      direction: HistoryDirection;
      table: GridThatReplaysRecordEntries;
    }) {
      const { takeHistoryEntry, applyViewSettingsWithoutHistoryEntry } =
        tableViewStore.getState();
      const entry = takeHistoryEntry(direction);
      if (isNil(entry)) {
        return;
      }
      const isUndo = direction === HistoryDirection.UNDO;
      switch (entry.kind) {
        case HistoryEntryKind.RECORDS:
          table.applyHistoryEntry({ entry: entry.gridEntry, direction });
          return;
        case HistoryEntryKind.VIEW_SETTINGS:
          applyViewSettingsWithoutHistoryEntry(
            isUndo ? entry.settingsBefore : entry.settingsAfter,
          );
          break;
        case HistoryEntryKind.FIELD_CREATED:
          entry.createdField
            .then((field) => {
              if (isNil(field)) {
                return;
              }
              if (isUndo) {
                deleteField(field);
              } else {
                restoreField(field);
              }
            })
            .catch(() => undefined);
          break;
        case HistoryEntryKind.FIELD_UPDATED:
          updateField({
            field: findCurrentField(entry.fieldUpdate.field),
            request: isUndo ? entry.undoRequest : entry.fieldUpdate.request,
          });
          break;
        case HistoryEntryKind.FIELD_DELETED:
          if (isUndo) {
            restoreField(entry.field);
          } else {
            deleteField(entry.field);
          }
          break;
        case HistoryEntryKind.FIELD_MOVED:
          moveField({
            field: findCurrentField(entry.fieldMove.field),
            position: isUndo
              ? entry.fieldMove.field.position
              : entry.fieldMove.position,
          });
          break;
      }
      dataGridScreenReaderA11y.announce(isUndo ? t('Undone') : t('Redone'));
    }

    return {
      undo: (table: GridThatReplaysRecordEntries) =>
        replayHistoryEntry({ direction: HistoryDirection.UNDO, table }),
      redo: (table: GridThatReplaysRecordEntries) =>
        replayHistoryEntry({ direction: HistoryDirection.REDO, table }),
    };
  },
};

type GridThatReplaysRecordEntries = Pick<DataGridInstance, 'applyHistoryEntry'>;
