import { Permission } from '@activepieces/core-utils';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { AutomationsPagination } from '@/features/automations/components/automations-pagination';
import { AutomationsSelectionBar } from '@/features/automations/components/automations-selection-bar';
import { MoveToFolderDialog } from '@/features/automations/components/move-to-folder-dialog';
import { RenameDialog } from '@/features/automations/components/rename-dialog';
import { foldersApi } from '@/features/folders';
import { useProjectsAuthorization } from '@/hooks/authorization-hooks';

import { ALL_ITEMS_KEY } from '../hooks/use-all-items';
import { useAllItemsActions } from '../hooks/use-all-items-actions';
import { AllItemsPins } from '../hooks/use-all-items-pins';
import { AllItemsEntry, allItemsEntries } from '../lib/all-items-entries';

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
  const [renaming, setRenaming] = useState<RenameState | null>(null);
  const [moving, setMoving] = useState<MoveState | null>(null);
  const clearSelection = () => setSelected(new Set());
  const actions = useAllItemsActions({ onDone: clearSelection });

  const totalPages = Math.max(1, Math.ceil(entries.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const shown = entries.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize,
  );
  const projectIds = useMemo(
    () => [
      ...new Set(entries.map((entry) => allItemsEntries.project(entry).id)),
    ],
    [entries],
  );
  const { checkAccess } = useProjectsAuthorization(projectIds);
  const canEdit = (entry: AllItemsEntry) =>
    checkAccess({
      projectId: allItemsEntries.project(entry).id,
      permission:
        entry.kind === 'flow' ? Permission.WRITE_FLOW : Permission.WRITE_TABLE,
    });
  const selectedEntries = shown.filter((entry) =>
    selected.has(allItemsEntries.key(entry)),
  );
  const moveProject = moving
    ? allItemsEntries.sharedProjectId(moving.entries)
    : null;
  const folders = useQuery({
    queryKey: [...ALL_ITEMS_KEY, 'folders', moveProject],
    queryFn: () =>
      moveProject ? foldersApi.list({ projectId: moveProject }) : [],
    enabled: moveProject !== null,
  });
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
          onRename={(entry) =>
            setRenaming({ entry, name: allItemsEntries.facts(entry).name })
          }
          onMove={(entry) => setMoving({ entries: [entry], folderId: '' })}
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
        onMoveClick={() =>
          setMoving({ entries: selectedEntries, folderId: '' })
        }
        onDeleteClick={() => actions.remove.mutateAsync(selectedEntries)}
        onExportClick={() => actions.exportEntries(selectedEntries)}
        onClearSelection={clearSelection}
      />
      <MoveToFolderDialog
        open={moving !== null}
        onOpenChange={(next) => !next && setMoving(null)}
        folders={folders.data ?? []}
        selectedFolderId={moving?.folderId ?? ''}
        onFolderChange={(folderId) =>
          setMoving((current) => current && { ...current, folderId })
        }
        onConfirm={() => {
          if (!moving) return;
          actions.move.mutate({
            entries: moving.entries,
            folderId: moving.folderId,
          });
          setMoving(null);
        }}
        isMoving={actions.move.isPending}
      />
      <RenameDialog
        open={renaming !== null}
        onOpenChange={(next) => !next && setRenaming(null)}
        value={renaming?.name ?? ''}
        onChange={(name) =>
          setRenaming((current) => current && { ...current, name })
        }
        onConfirm={() => {
          if (!renaming || renaming.name.trim().length === 0) return;
          actions.rename.mutate({
            entry: renaming.entry,
            name: renaming.name.trim(),
          });
          setRenaming(null);
        }}
        isRenaming={actions.rename.isPending}
      />
    </>
  );
}

const DEFAULT_PAGE_SIZE = 20;

type RenameState = { entry: AllItemsEntry; name: string };

type MoveState = { entries: AllItemsEntry[]; folderId: string };
