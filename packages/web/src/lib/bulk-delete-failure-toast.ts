import { ReactNode } from 'react';
import { toast } from 'sonner';

import { internalErrorMessage } from '@/components/ui/sonner';
import { apiErrors } from '@/lib/api-errors';

export function sharedFailureReason(
  failed: { error: unknown }[],
): string | undefined {
  const reasons = new Set(
    failed.map(({ error }) =>
      apiErrors.userFacingMessage(error, internalErrorMessage()),
    ),
  );
  return reasons.size === 1 ? [...reasons][0] : undefined;
}

export const bulkDeleteFailureToast = ({
  title,
  failed,
}: {
  title: ReactNode;
  failed: { error: unknown }[];
}) => {
  toast.error(title, { description: sharedFailureReason(failed) });
};
