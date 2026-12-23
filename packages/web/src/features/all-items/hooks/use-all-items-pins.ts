import { tryCatchSync } from '@activepieces/core-utils';
import { t } from 'i18next';
import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { pinnedItemsStorage } from '@/features/automations/lib/pinned-items-storage';
import { authenticationSession } from '@/lib/authentication-session';

import { AllItemsEntry, allItemsEntries } from '../lib/all-items-entries';

export function useAllItemsPins(projectIds: string[]) {
  const userId = authenticationSession.getCurrentUserId() ?? '';
  const stored = useMemo(
    () =>
      new Map(
        projectIds.map((projectId) => [
          projectId,
          pinnedItemsStorage.read({ projectId, userId }),
        ]),
      ),
    [projectIds, userId],
  );
  const [edited, setEdited] = useState<Map<string, string[]>>(new Map());
  const lists = useMemo(
    () => new Map([...stored, ...edited]),
    [stored, edited],
  );
  const ranks = useMemo(
    () =>
      new Map(
        [...lists].flatMap(([projectId, list]) =>
          list.map((id, index): [string, number] => [
            pinKey({ projectId, id }),
            index,
          ]),
        ),
      ),
    [lists],
  );

  const rank = useCallback(
    (entry: AllItemsEntry) =>
      ranks.get(entryPinKey(entry)) ?? Number.POSITIVE_INFINITY,
    [ranks],
  );

  const isPinned = (entry: AllItemsEntry) => ranks.has(entryPinKey(entry));

  const toggle = (entry: AllItemsEntry) => {
    const projectId = allItemsEntries.project(entry).id;
    const id = allItemsEntries.id(entry);
    const current = lists.get(projectId) ?? [];
    const pinned = current.includes(id);
    const next = pinned
      ? current.filter((candidate) => candidate !== id)
      : [id, ...current];
    const { error } = tryCatchSync(() =>
      pinnedItemsStorage.write({ projectId, userId, list: next }),
    );
    if (error) {
      toast.error(t('Could not save your favorites in this browser.'));
      return;
    }
    setEdited((previous) => new Map(previous).set(projectId, next));
    toast.success(
      pinned
        ? t('Removed from favorites.')
        : t('Favorited and moved to the top.'),
    );
  };

  return { isPinned, rank, toggle };
}

function entryPinKey(entry: AllItemsEntry): string {
  return pinKey({
    projectId: allItemsEntries.project(entry).id,
    id: allItemsEntries.id(entry),
  });
}

function pinKey({ projectId, id }: { projectId: string; id: string }): string {
  return `${projectId}:${id}`;
}

export type AllItemsPins = ReturnType<typeof useAllItemsPins>;
