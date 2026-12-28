import { t } from 'i18next';
import { useCallback, useState } from 'react';
import { useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { authenticationSession } from '@/lib/authentication-session';

import { pinnedItemsStorage } from '../lib/pinned-items-storage';

export function usePinnedItems() {
  const { projectId: projectIdFromUrl } = useParams<{ projectId: string }>();
  const projectId = projectIdFromUrl ?? authenticationSession.getProjectId()!;
  const userId = authenticationSession.getCurrentUserId()!;

  const [pinnedList, setPinnedList] = useState<string[]>(() =>
    pinnedItemsStorage.read({ projectId, userId }),
  );

  const pinnedIds = new Set(pinnedList);

  const isPinned = useCallback(
    (itemId: string) => pinnedList.includes(itemId),
    [pinnedList],
  );

  const pinOrder = useCallback(
    (itemId: string) => {
      const idx = pinnedList.indexOf(itemId);
      return idx === -1 ? Infinity : idx;
    },
    [pinnedList],
  );

  const togglePin = useCallback(
    (itemId: string) => {
      const wasPinned = pinnedList.includes(itemId);
      setPinnedList((prev) => {
        const idx = prev.indexOf(itemId);
        let next: string[];
        if (idx !== -1) {
          next = prev.filter((id) => id !== itemId);
        } else {
          next = [itemId, ...prev];
        }
        pinnedItemsStorage.write({ projectId, userId, list: next });
        return next;
      });
      if (wasPinned) {
        toast.success(t('Removed from favorites.'));
      } else {
        toast.success(t('Favorited and moved to the top.'));
      }
    },
    [projectId, userId, pinnedList],
  );

  const unpinItem = useCallback(
    (itemId: string) => {
      setPinnedList((prev) => {
        if (!prev.includes(itemId)) return prev;
        const next = prev.filter((id) => id !== itemId);
        pinnedItemsStorage.write({ projectId, userId, list: next });
        return next;
      });
    },
    [projectId, userId],
  );

  return { pinnedIds, pinnedList, isPinned, pinOrder, togglePin, unpinItem };
}
