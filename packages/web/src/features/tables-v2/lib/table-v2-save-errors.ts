import { ErrorCode } from '@activepieces/core-utils';
import { isNil } from '@activepieces/shared';
import { t } from 'i18next';

import { internalErrorToast } from '@/components/ui/sonner';
import { api } from '@/lib/api';

function showToast(error: unknown): void {
  const tablesMessage = findTablesMessage(error);
  internalErrorToast({
    error: isNil(tablesMessage) ? error : undefined,
    title: t("Couldn't save changes"),
    fallback: tablesMessage,
  });
}

function findTablesMessage(error: unknown): string | undefined {
  if (api.isApError(error, ErrorCode.TABLES_BUSY)) {
    return t(
      'This Table is busy with another change. Try again in a few seconds.',
    );
  }
  if (api.isApError(error, ErrorCode.TABLES_VALIDATION)) {
    return t(
      'A value no longer fits its Field. Refresh the page and try again.',
    );
  }
  return undefined;
}

export const tableV2SaveErrors = {
  showToast,
};
