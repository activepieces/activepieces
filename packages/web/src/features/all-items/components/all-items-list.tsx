import { useState } from 'react';

import { AutomationsPagination } from '@/features/automations/components/automations-pagination';
import { AutomationsSelectionBar } from '@/features/automations/components/automations-selection-bar';

import { useAllItemsEditing } from '../hooks/use-all-items-editing';
import { AllItemsPins } from '../hooks/use-all-items-pins';
import { AllItemsEntry, allItemsEntries } from '../lib/all-items-entries';

import { AllItemsEditDialogs } from './all-items-edit-dialogs';
import { AllItemsTable } from './all-items-table';

export function AllItemsList({
  entries,
  pins,
  onOpen,
}: {
  entries: AllItemsEntry[];
  pins: AllItemsPins;
  onOpen: (entry: AllItemsEntry) => void;
}) {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const clearSelection = () => setSelected(new Set());
  const editing = useAllItemsEditing({ entries, onDone: clearSelection });
  const { actions, canEdit } = editing;

  const totalPages = Math.max(1, Math.ceil(entries.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const shown = entries.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize,
  );
  const selectedEntries = shown.filter((entry) =>
    selected.has(allItemsEntries.key(entry)),
  );
  const goToPage = (next: number) => {
    setPage(next);
    clearSelection();
  };
  const toggle = (key: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const toggleAll = () =>
    setSelected(
      selectedEntries.length === shown.length
        ? new Set()
        : new Set(shown.map((entry) => allItemsEntries.key(entry))),
    );

  return (
    <>
      <div className="flex flex-col gap-4">
        <AllItemsTable
          entries={shown}
          selected={selected}
          onToggle={toggle}
          onToggleAll={toggleAll}
          onOpen={onOpen}
          onRename={editing.startRename}
          onMove={(entry) => editing.startMove([entry])}
          actions={actions}
          pins={pins}
          canEdit={canEdit}
        />
        <AutomationsPagination
          currentPage={currentPage}
          totalPages={totalPages}
          pageSize={pageSize}
          onPageSizeChange={(size) => {
            setPageSize(size);
            goToPage(0);
          }}
          onPrevPage={() => goToPage(Math.max(0, currentPage - 1))}
          onNextPage={() => goToPage(Math.min(totalPages - 1, currentPage + 1))}
        />
      </div>
      <AutomationsSelectionBar
        selectedCount={selectedEntries.length}
        isDeleting={actions.remove.isPending}
        isMoving={actions.move.isPending}
        isExporting={actions.isExporting}
        hasMovableItems={
          selectedEntries.length > 0 &&
          allItemsEntries.sharedProjectId(selectedEntries) !== null
        }
        hasExportableItems={selectedEntries.length > 0}
        canEdit={selectedEntries.every(canEdit)}
        onMoveClick={() => editing.startMove(selectedEntries)}
        onDeleteClick={() => actions.remove.mutateAsync(selectedEntries)}
        onExportClick={() => actions.exportEntries(selectedEntries)}
        onClearSelection={clearSelection}
      />
      <AllItemsEditDialogs editing={editing} />
    </>
  );
}

const DEFAULT_PAGE_SIZE = 20;
