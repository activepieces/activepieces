import { tryCatchSync } from '@activepieces/core-utils';

function read({
  projectId,
  userId,
}: {
  projectId: string;
  userId: string;
}): string[] {
  const { data } = tryCatchSync(() =>
    JSON.parse(localStorage.getItem(storageKey({ projectId, userId })) ?? '[]'),
  );
  return isStringArray(data) ? data : [];
}

function write({
  projectId,
  userId,
  list,
}: {
  projectId: string;
  userId: string;
  list: string[];
}): void {
  localStorage.setItem(storageKey({ projectId, userId }), JSON.stringify(list));
}

function storageKey({
  projectId,
  userId,
}: {
  projectId: string;
  userId: string;
}): string {
  return `${STORAGE_KEY_PREFIX}${projectId}_${userId}`;
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

const STORAGE_KEY_PREFIX = 'ap_pinned_items_';

export const pinnedItemsStorage = { read, write };
