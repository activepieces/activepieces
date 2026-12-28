import { MoveToFolderDialog } from '@/features/automations/components/move-to-folder-dialog';
import { RenameDialog } from '@/features/automations/components/rename-dialog';

import { AllItemsEditing } from '../hooks/use-all-items-editing';

export function AllItemsEditDialogs({ editing }: { editing: AllItemsEditing }) {
  const { actions, moving, setMoving, renaming, setRenaming } = editing;
  return (
    <>
      <MoveToFolderDialog
        open={moving !== null}
        onOpenChange={(next) => !next && setMoving(null)}
        folders={editing.folders}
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
