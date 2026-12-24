import { Permission } from '@activepieces/core-utils';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { foldersApi } from '@/features/folders';
import { useProjectsAuthorization } from '@/hooks/authorization-hooks';

import { AllItemsEntry, allItemsEntries } from '../lib/all-items-entries';

import { ALL_ITEMS_KEY } from './use-all-items';
import { useAllItemsActions } from './use-all-items-actions';

export function useAllItemsEditing({
  entries,
  onDone,
}: {
  entries: AllItemsEntry[];
  onDone: () => void;
}) {
  const [renaming, setRenaming] = useState<RenameState | null>(null);
  const [moving, setMoving] = useState<MoveState | null>(null);
  const actions = useAllItemsActions({ onDone });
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
  const moveProject = moving
    ? allItemsEntries.sharedProjectId(moving.entries)
    : null;
  const folders = useQuery({
    queryKey: [...ALL_ITEMS_KEY, 'folders', moveProject],
    queryFn: () =>
      moveProject ? foldersApi.list({ projectId: moveProject }) : [],
    enabled: moveProject !== null,
  });

  return {
    actions,
    canEdit,
    renaming,
    setRenaming,
    moving,
    setMoving,
    folders: folders.data ?? [],
    startRename: (entry: AllItemsEntry) =>
      setRenaming({ entry, name: allItemsEntries.facts(entry).name }),
    startMove: (moved: AllItemsEntry[]) =>
      setMoving({ entries: moved, folderId: '' }),
  };
}

export type AllItemsEditing = ReturnType<typeof useAllItemsEditing>;

type RenameState = { entry: AllItemsEntry; name: string };

type MoveState = { entries: AllItemsEntry[]; folderId: string };
