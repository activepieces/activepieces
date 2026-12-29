import { QueryClient } from '@tanstack/react-query';

import { tablesV2QueryKeys } from './tables-v2-query-keys';

function waitUntilSettled({
  queryClient,
  tableExternalId,
  signal,
}: {
  queryClient: QueryClient;
  tableExternalId: string;
  signal?: AbortSignal;
}): Promise<void> {
  const mutationKey = tablesV2QueryKeys.pendingChanges({ tableExternalId });
  const hasPendingChanges = () => queryClient.isMutating({ mutationKey }) > 0;
  if (!hasPendingChanges()) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const stopWaiting = () => {
      unsubscribe();
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      stopWaiting();
      reject(signal?.reason);
    };
    const unsubscribe = queryClient.getMutationCache().subscribe(() => {
      if (!hasPendingChanges()) {
        stopWaiting();
        resolve();
      }
    });
    signal?.addEventListener('abort', onAbort);
  });
}

export const tableV2PendingChanges = { waitUntilSettled };
