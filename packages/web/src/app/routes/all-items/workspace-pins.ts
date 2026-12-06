import { tryCatchSync } from '@activepieces/core-utils';
import { t } from 'i18next';
import { useState } from 'react';
import { toast } from 'sonner';

import { pinnedItemsStore } from '@/features/automations/hooks/use-pinned-items';
import { authenticationSession } from '@/lib/authentication-session';

import { WorkspaceEntry, workspaceEntries } from './workspace-entries';

export function useWorkspacePins(projectIds: string[]) {
  const userId = authenticationSession.getCurrentUserId() ?? '';
  const [, setVersion] = useState(0);
  const lists: Record<string, string[]> = Object.fromEntries(
    projectIds.map((projectId) => [
      projectId,
      pinnedItemsStore.read(projectId, userId),
    ]),
  );

  const isPinned = (entry: WorkspaceEntry) =>
    (lists[workspaceEntries.project(entry).id] ?? []).includes(
      workspaceEntries.id(entry),
    );

  const rank = (entry: WorkspaceEntry) => {
    const index = (lists[workspaceEntries.project(entry).id] ?? []).indexOf(
      workspaceEntries.id(entry),
    );
    return index === -1 ? Number.POSITIVE_INFINITY : index;
  };

  const toggle = (entry: WorkspaceEntry) => {
    const projectId = workspaceEntries.project(entry).id;
    const id = workspaceEntries.id(entry);
    const current = lists[projectId] ?? [];
    const pinned = current.includes(id);
    const next = pinned
      ? current.filter((candidate) => candidate !== id)
      : [id, ...current];
    const { error } = tryCatchSync(() =>
      pinnedItemsStore.write(projectId, userId, next),
    );
    if (error) {
      toast.error(t('Could not save your favorites in this browser.'));
      return;
    }
    setVersion((value) => value + 1);
    toast.success(
      pinned
        ? t('Removed from favorites.')
        : t('Favorited and moved to the top.'),
    );
  };

  return { isPinned, rank, toggle };
}
